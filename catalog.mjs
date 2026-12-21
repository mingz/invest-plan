export const categories = ['国内', '港股', '美股', 'ETF', '商品', '债券'];

const palette = {
  国内: '#10ac91', 港股: '#ed685e', 美股: '#8865e9',
  ETF: '#169dc1', 商品: '#d89106', 债券: '#3183ef',
};

function fund(code, name, description, market, color = palette[market]) {
  const tags = [market];
  if (market !== 'ETF' && description.includes('ETF')) tags.push('ETF');
  return { code, name, description, tags, color, kind: 'fund' };
}

function bill(weeks) {
  const code = `US${weeks}W`;
  const name = weeks === 13 ? '美国国债' : `美国国债 ${weeks} 周`;
  return { code, name, description: `${weeks} 周国库券滚动代理`, tags: ['债券'],
    color: palette.债券, kind: 'bill', days: weeks * 7 };
}

function stocks(market, currency, entries) {
  return entries.map(([code, name, alias]) => ({
    code, name, description: `${market === '国内' ? 'A 股' : market}个股 · ${currency} · ${alias}`,
    tags: [market], color: palette[market], kind: 'stock',
  }));
}

export const catalog = [
  fund('510300', '沪深300', '华泰柏瑞沪深300 ETF', '国内'),
  fund('510500', '中证500', '南方中证500 ETF', '国内', '#169dc1'),
  fund('510050', '上证50', '华夏上证50 ETF', '国内'),
  fund('512100', '中证1000', '南方中证1000 ETF', '国内'),
  fund('159915', '创业板指', '易方达创业板 ETF', '国内'),
  fund('588000', '科创50', '华夏科创50 ETF', '国内'),
  fund('510880', '上证红利', '华泰柏瑞红利 ETF', '国内'),
  fund('512480', '半导体', '国联安半导体 ETF', '国内'),
  fund('512880', '证券公司', '国泰证券 ETF', '国内'),
  fund('512690', '中证酒', '鹏华酒 ETF', '国内'),
  ...stocks('国内', '人民币', [
    ['600519', '贵州茅台', '白酒'], ['300750', '宁德时代', '动力电池'],
    ['002594', '比亚迪 A', '新能源车'], ['600036', '招商银行', '银行'],
    ['601318', '中国平安', '保险'], ['600900', '长江电力', '水电'],
    ['000333', '美的集团', '家电'], ['601398', '工商银行', '银行'],
  ]),
  fund('159920', '恒生指数', '华夏恒生 ETF', '港股'),
  fund('513180', '恒生科技', '华夏恒生科技 ETF', '港股'),
  fund('510900', '恒生中国企业', '易方达恒生中国企业 ETF', '港股'),
  fund('513330', '恒生互联网', '华夏恒生互联网 ETF', '港股'),
  fund('513060', '恒生医疗保健', '博时恒生医疗 ETF', '港股'),
  fund('513120', '港股创新药', '广发港股创新药 ETF', '港股'),
  ...stocks('港股', '港元', [
    ['00700', '腾讯控股', 'Tencent'], ['09988', '阿里巴巴', 'Alibaba'],
    ['03690', '美团', 'Meituan'], ['01810', '小米集团', 'Xiaomi'],
    ['01211', '比亚迪 H', 'BYD'], ['00941', '中国移动', 'China Mobile'],
    ['00005', '汇丰控股', 'HSBC'], ['01299', '友邦保险', 'AIA'],
  ]),
  fund('513500', '标普500', '博时标普500 ETF', '美股'),
  fund('513100', '纳斯达克100', '国泰纳斯达克100 ETF', '美股', '#f06170'),
  fund('513290', '纳指生物科技', '汇添富纳斯达克生物科技 ETF', '美股'),
  fund('161128', '标普信息科技', '易方达标普信息科技 LOF A', '美股'),
  ...stocks('美股', '美元', [
    ['AAPL', '苹果', 'Apple'], ['MSFT', '微软', 'Microsoft'],
    ['NVDA', '英伟达', 'NVIDIA'], ['TSLA', '特斯拉', 'Tesla'],
    ['AMZN', '亚马逊', 'Amazon'], ['GOOGL', '谷歌 A', 'Alphabet'],
    ['META', 'Meta 平台', 'Facebook'], ['BRK.B', '伯克希尔 B', 'Berkshire Hathaway'],
  ]),
  fund('513050', '中概互联网', '易方达中概互联网 ETF（美股与港股）', 'ETF'),
  fund('513030', '德国 DAX', '华安德国 DAX ETF', 'ETF'),
  fund('518880', '黄金', '华安黄金 ETF', '商品', '#ed9d09'),
  fund('161226', '白银期货', '国投瑞银白银期货 LOF A', '商品'),
  fund('501018', '原油', '南方原油 LOF A', '商品'),
  fund('159980', '有色金属期货', '大成有色金属期货 ETF', '商品'),
  fund('159985', '豆粕期货', '华夏饲料豆粕期货 ETF', '商品'),
  fund('159981', '能源化工期货', '建信能源化工期货 ETF', '商品'),
  fund('511010', '5 年国债', '国泰上证 5 年期国债 ETF', '债券'),
  fund('511260', '10 年国债', '国泰上证 10 年期国债 ETF', '债券'),
  fund('511380', '可转债', '博时可转债及可交换债券 ETF', '债券'),
  bill(4), bill(13), bill(26), bill(52),
];

export const assets = Object.fromEntries(catalog.map(a => [a.code, a]));

export function searchCatalog(category, text) {
  const normalize = s => s.toLowerCase().replace(/\s+/g, '');
  const term = normalize(text);
  return catalog.filter(a => (!category || a.tags.includes(category)) &&
    normalize(`${a.name} ${a.code} ${a.description}`).includes(term));
}
