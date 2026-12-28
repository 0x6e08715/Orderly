export interface IndustryPreset {
  id: string;
  label: string;
  color: string;
  stages: string[];
  clientLabel: string;
  codeLabel: string;
  locationLabel: string;
  ownerLabel: string;
  timeLabel: string;
  statuses: string[];
  desc: string;
}

/**
 * 面向软件项目管理的行业 / 项目类型模板。
 * 选好类型后阶段、字段叫法、状态就配好了，全部可以再改。
 */
export const INDUSTRIES: IndustryPreset[] = [
  {
    id: 'software',
    label: '软件开发',
    color: '#007aff',
    stages: ['需求分析', '技术设计', '开发实现', '测试验证', '发布上线', '运维迭代'],
    clientLabel: '客户 / 产品线',
    codeLabel: '项目编号',
    locationLabel: '代码仓库 / 环境',
    ownerLabel: '项目负责人',
    timeLabel: '周期',
    statuses: ['规划中', '进行中', '联调中', '测试中', '已上线', '已暂停', '已归档'],
    desc: '自研或外包软件项目：从需求、技术设计、开发实现到测试、发布与运维迭代。',
  },
  {
    id: 'iteration',
    label: '产品迭代',
    color: '#0e9f6e',
    stages: ['需求收集', '方案评审', '排期开发', '测试验收', '发布上线', '数据复盘'],
    clientLabel: '需求方 / 产品线',
    codeLabel: '需求单号',
    locationLabel: '代码仓库 / 环境',
    ownerLabel: '产品负责人',
    timeLabel: '迭代周期',
    statuses: ['规划中', '评审中', '开发中', '测试中', '已上线', '已暂停'],
    desc: '按迭代推进需求：收集、评审、排期开发、验收上线、数据复盘。',
  },
  {
    id: 'release',
    label: '版本发布',
    color: '#d97706',
    stages: ['代码冻结', '回归测试', '发布评审', '灰度发布', '全量发布', '线上观察'],
    clientLabel: '产品线 / 业务方',
    codeLabel: '版本号',
    locationLabel: '发布环境',
    ownerLabel: '发布负责人',
    timeLabel: '发布窗口',
    statuses: ['准备中', '测试中', '待发布', '灰度中', '已发布', '已回滚', '已归档'],
    desc: '大版本 / 里程碑发布：代码冻结、回归、评审、灰度、全量与线上观察。',
  },
  {
    id: 'delivery',
    label: '客户实施交付',
    color: '#7c3aed',
    stages: ['售前沟通', '合同签约', '需求调研', '实施配置', '联调测试', '上线验收', '运维支持'],
    clientLabel: '客户',
    codeLabel: '合同 / 项目编号',
    locationLabel: '部署方式 / 地址',
    ownerLabel: '实施负责人',
    timeLabel: '交付周期',
    statuses: ['跟进中', '已签约', '实施中', '联调中', '已验收', '运维中', '已归档'],
    desc: 'To B 软件交付与私有化部署：调研、配置、联调、验收、运维。',
  },
  {
    id: 'ops',
    label: '运维与支持',
    color: '#0ea5e9',
    stages: ['问题受理', '定位排查', '修复验证', '变更发布', '复盘归档'],
    clientLabel: '服务对象',
    codeLabel: '工单 / 服务单号',
    locationLabel: '部署环境',
    ownerLabel: '值班负责人',
    timeLabel: '处理时限',
    statuses: ['待处理', '处理中', '待验证', '已解决', '观察中', '已关闭'],
    desc: '线上问题、客户工单与运维支持：受理、排查、修复、变更、复盘。',
  },
  {
    id: 'personal',
    label: '个人资料整理',
    color: '#db2777',
    stages: ['进行中', '已归档'],
    clientLabel: '相关方',
    codeLabel: '编号',
    locationLabel: '存放位置',
    ownerLabel: '负责人',
    timeLabel: '时间',
    statuses: ['进行中', '已归档'],
    desc: '学习笔记、证书、个人项目等资料归档，字段更精简。',
  },
  {
    id: 'other',
    label: '其他项目',
    color: '#64748b',
    stages: ['筹备', '进行中', '收尾', '已完成'],
    clientLabel: '委托方',
    codeLabel: '编号',
    locationLabel: '地点 / 位置',
    ownerLabel: '负责人',
    timeLabel: '周期',
    statuses: ['进行中', '暂停', '已完成', '已归档'],
    desc: '从筹备、进行中、收尾起步，阶段和字段随时改成自己的叫法。',
  },
];

/** Apple 系统色：蓝 / 靛蓝 / 紫 / 粉 / 橙 / 绿 / 青 / 石墨 */
export const PROJECT_COLORS = ['#007aff', '#5856d6', '#af52de', '#ff2d55', '#ff9500', '#34c759', '#30b0c7', '#8e8e93'];

export const DEFAULT_INDUSTRY = 'software';

export function presetOf(id: string | undefined | null): IndustryPreset {
  return INDUSTRIES.find((p) => p.id === id) ?? INDUSTRIES.find((p) => p.id === 'other') ?? INDUSTRIES[INDUSTRIES.length - 1];
}
