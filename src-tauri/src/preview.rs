use crate::models::{DocBlock, PreviewResult, SheetData};
use calamine::{open_workbook_auto, Data, Reader};
use quick_xml::events::Event;
use quick_xml::Reader as XmlReader;
use std::fs::File;
use std::io::Read;
use std::path::Path;

const TEXT_LIMIT: usize = 300 * 1024;

pub fn preview_kind(ext: &str) -> &'static str {
    match ext.to_lowercase().as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" | "avif" => "image",
        "mp4" | "webm" | "mov" | "m4v" | "mkv" | "avi" => "video",
        "mp3" | "wav" | "flac" | "m4a" | "ogg" | "aac" => "audio",
        "pdf" => "pdf",
        "txt" | "md" | "markdown" | "csv" | "tsv" | "log" | "json" | "xml" | "yaml" | "yml" | "toml" | "ini" | "conf"
        | "rs" | "ts" | "tsx" | "js" | "jsx" | "css" | "html" | "htm" | "py" | "java" | "c" | "h" | "cpp" | "go"
        | "sql" | "sh" | "bat" | "ps1" | "kml" | "geojson" => "text",
        "docx" | "doc" | "wps" | "rtf" => "docx",
        "xlsx" | "xls" | "xlsm" | "et" => "xlsx",
        "dwg" | "dxf" => "cad",
        _ => "unsupported",
    }
}

pub fn preview_file(path: &Path) -> PreviewResult {
    let meta = std::fs::metadata(path).ok();
    let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let mtime = meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .map(crate::db::unix_mtime)
        .unwrap_or(0);
    let ext = path.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).unwrap_or_default();
    let title = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
    let kind = preview_kind(&ext).to_string();

    let mut result = PreviewResult {
        kind: kind.clone(),
        path: path.to_string_lossy().to_string(),
        title,
        ext: ext.clone(),
        size,
        mtime,
        text: None,
        blocks: None,
        sheets: None,
        message: None,
    };

    match kind.as_str() {
        "text" => match read_text(path) {
            Ok(t) => result.text = Some(t),
            Err(e) => result.message = Some(e),
        },
        "docx" => {
            if ext == "docx" {
                match read_docx(path) {
                    Ok(blocks) => result.blocks = Some(blocks),
                    Err(e) => result.message = Some(e),
                }
            } else {
                result.message = Some("旧版 Word/WPS 文档暂不支持预览，可用系统程序打开。".into());
            }
        }
        "xlsx" => {
            if ext == "xlsx" || ext == "xlsm" || ext == "xls" {
                match read_xlsx(path) {
                    Ok(sheets) => result.sheets = Some(sheets),
                    Err(e) => result.message = Some(e),
                }
            } else {
                result.message = Some("该表格格式暂不支持预览。".into());
            }
        }
        "cad" => {
            result.message = Some("DWG / DXF 图纸预览将在后续版本支持，当前可点击「用系统程序打开」。".into());
        }
        "image" | "video" | "audio" | "pdf" => {}
        _ => {
            result.message = Some("暂不支持预览此类型的文件。".into());
        }
    }
    result
}

/// Read a text file (UTF-8 or GBK/GB18030) with a byte limit — used for KML / GeoJSON import.
pub fn read_text_file(path: &Path, limit: usize) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    let mut buf: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 64 * 1024];
    loop {
        if buf.len() >= limit {
            break;
        }
        let n = f.read(&mut chunk).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        let remain = limit - buf.len();
        buf.extend_from_slice(&chunk[..n.min(remain)]);
    }
    let bytes = if buf.starts_with(&[0xEF, 0xBB, 0xBF]) { &buf[3..] } else { &buf[..] };
    match std::str::from_utf8(bytes) {
        Ok(s) => Ok(s.to_string()),
        Err(_) => {
            let (cow, _, _) = encoding_rs::GB18030.decode(bytes);
            Ok(cow.into_owned())
        }
    }
}

fn read_text(path: &Path) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; TEXT_LIMIT];
    let mut n = 0usize;
    loop {
        let read = f.read(&mut buf[n..]).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        n += read;
        if n >= TEXT_LIMIT {
            break;
        }
    }
    let bytes = &buf[..n];
    let bytes = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) { &bytes[3..] } else { bytes };
    let (text, _) = match std::str::from_utf8(bytes) {
        Ok(s) => (s.to_string(), false),
        Err(_) => {
            let (cow, _, _) = encoding_rs::GB18030.decode(bytes);
            (cow.into_owned(), true)
        }
    };
    if n >= TEXT_LIMIT {
        Ok(format!("{}\n\n……（文件较大，仅显示前 {} KB）", text, TEXT_LIMIT / 1024))
    } else {
        Ok(text)
    }
}

// ---------------- DOCX ----------------

#[derive(Default)]
struct ParaState {
    style: String,
    list: bool,
    text: String,
}

fn style_to_kind(style: &str) -> Option<String> {
    let s = style.trim().to_lowercase();
    if s.is_empty() {
        return None;
    }
    let level = if let Some(rest) = s.strip_prefix("heading") {
        rest.trim().parse::<u8>().ok()
    } else if let Some(rest) = s.strip_prefix("标题") {
        rest.trim().parse::<u8>().ok()
    } else if s == "title" || s == "标题" {
        Some(1)
    } else if let Ok(n) = s.parse::<u8>() {
        Some(n)
    } else {
        None
    };
    level.filter(|n| (1..=6).contains(n)).map(|n| format!("h{}", n))
}

fn attr_val(e: &quick_xml::events::BytesStart<'_>, wanted: &[&[u8]]) -> Option<String> {
    for a in e.attributes().flatten() {
        let key = a.key.as_ref();
        if wanted.iter().any(|w| *w == key) {
            if let Ok(v) = a.unescape_value() {
                return Some(v.to_string());
            }
        }
    }
    None
}

fn read_docx(path: &Path) -> Result<Vec<DocBlock>, String> {
    let file = File::open(path).map_err(|e| format!("无法打开文件：{}", e))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("不是有效的 docx 文件：{}", e))?;
    let mut xml = String::new();
    {
        let mut doc = archive
            .by_name("word/document.xml")
            .map_err(|_| "docx 中缺少 document.xml".to_string())?;
        doc.read_to_string(&mut xml).map_err(|e| e.to_string())?;
    }
    let mut reader = XmlReader::from_str(&xml);
    reader.config_mut().trim_text(false);
    let mut buf: Vec<u8> = Vec::new();
    let mut blocks: Vec<DocBlock> = Vec::new();
    let mut para = ParaState::default();
    let mut in_text = false;
    let mut in_p = false;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) => match e.local_name().as_ref() {
                b"p" => {
                    para = ParaState::default();
                    in_p = true;
                }
                b"pStyle" if in_p => {
                    if let Some(v) = attr_val(&e, &[b"w:val", b"val"]) {
                        para.style = v;
                    }
                }
                b"numPr" if in_p => para.list = true,
                b"t" => in_text = true,
                b"tab" if in_p => para.text.push('\t'),
                b"br" | b"cr" if in_p => para.text.push('\n'),
                _ => {}
            },
            Ok(Event::Empty(e)) => match e.local_name().as_ref() {
                b"pStyle" if in_p => {
                    if let Some(v) = attr_val(&e, &[b"w:val", b"val"]) {
                        para.style = v;
                    }
                }
                b"numPr" if in_p => para.list = true,
                b"tab" if in_p => para.text.push('\t'),
                b"br" | b"cr" if in_p => para.text.push('\n'),
                _ => {}
            },
            Ok(Event::End(e)) => match e.local_name().as_ref() {
                b"t" => in_text = false,
                b"p" if in_p => {
                    let text = para.text.split_whitespace().collect::<Vec<_>>().join(" ");
                    if !text.is_empty() {
                        let kind = style_to_kind(&para.style)
                            .unwrap_or_else(|| if para.list { "li".into() } else { "p".into() });
                        blocks.push(DocBlock { kind, text });
                    }
                    para = ParaState::default();
                    in_p = false;
                }
                _ => {}
            },
            Ok(Event::Text(t)) => {
                if in_text {
                    if let Ok(s) = t.unescape() {
                        para.text.push_str(&s);
                    }
                }
            }
            Ok(Event::CData(c)) => {
                if in_text {
                    para.text.push_str(&String::from_utf8_lossy(&c));
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(format!("解析 docx 失败：{}", e)),
            _ => {}
        }
        buf.clear();
    }
    if blocks.is_empty() {
        return Err("文档里没有可提取的文字内容".into());
    }
    Ok(blocks)
}

// ---------------- XLSX ----------------

fn cell_to_string(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        Data::String(s) => s.trim().to_string(),
        Data::Float(f) => {
            if (f.fract()).abs() < 1e-9 && f.abs() < 1e15 {
                format!("{}", *f as i64)
            } else {
                let s = format!("{:.4}", f);
                s.trim_end_matches('0').trim_end_matches('.').to_string()
            }
        }
        Data::Int(i) => i.to_string(),
        Data::Bool(b) => if *b { "TRUE".into() } else { "FALSE".into() },
        Data::DateTime(dt) => dt.to_string(),
        Data::DateTimeIso(s) => s.clone(),
        Data::DurationIso(s) => s.clone(),
        Data::Error(e) => format!("#ERR:{:?}", e),
    }
}

fn read_xlsx(path: &Path) -> Result<Vec<SheetData>, String> {
    let mut wb = open_workbook_auto(path).map_err(|e| format!("无法读取表格：{}", e))?;
    let names = wb.sheet_names().to_vec();
    let mut sheets = Vec::new();
    for name in names.iter().take(8) {
        let range = match wb.worksheet_range(name) {
            Ok(r) => r,
            Err(_) => continue,
        };
        let mut rows: Vec<Vec<String>> = Vec::new();
        let mut truncated = false;
        for (ri, row) in range.rows().enumerate() {
            if ri >= 300 {
                truncated = true;
                break;
            }
            let mut cells: Vec<String> = row.iter().take(40).map(cell_to_string).collect();
            while cells.last().map(|s| s.is_empty()).unwrap_or(false) {
                cells.pop();
            }
            rows.push(cells);
        }
        while rows.last().map(|r| r.is_empty()).unwrap_or(false) {
            rows.pop();
        }
        sheets.push(SheetData { name: name.clone(), rows, truncated });
    }
    if sheets.is_empty() {
        return Err("表格里没有可显示的内容".into());
    }
    Ok(sheets)
}
