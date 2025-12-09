require('dotenv').config();
const TradingView = require('./main');

// 简化的测试脚本，专注于核心功能
async function simpleTest() {
  console.log('=== TradingView API - 简化测试 ===\n');
  
  // 检查会话信息
  if (!process.env.SESSION) {
    console.error('❌ 错误：请在.env文件中设置SESSION变量');
    console.error('ℹ️  获取方法：');
    console.error('   1. 登录TradingView网站');
    console.error('   2. 打开浏览器开发者工具（F12）');
    console.error('   3. 切换到"应用程序"或"存储"选项卡');
    console.error('   4. 找到"Cookies" > "https://www.tradingview.com"');
    console.error('   5. 复制"sessionid"的值并粘贴到.env文件中');
    return;
  }
  
  if (!process.env.SIGNATURE) {
    console.warn('⚠️  警告：未设置SIGNATURE变量（sessionid_sign cookie）');
    console.warn('   部分功能可能受限，建议设置此变量');
  }
  
  console.log('✅ 会话信息已加载');
  console.log('   SESSION:', process.env.SESSION.substring(0, 10) + '...');
  console.log('   SIGNATURE:', process.env.SIGNATURE ? process.env.SIGNATURE.substring(0, 10) + '...' : '未设置');
  console.log('\n');
  
  try {
    // 测试1：获取私人指标
    console.log('1. 测试：获取私人指标...');
    const privateIndicators = await TradingView.getPrivateIndicators(
      process.env.SESSION,
      process.env.SIGNATURE
    );
    
    console.log(`   结果：找到 ${privateIndicators.length} 个私人指标`);
    privateIndicators.forEach((indic, index) => {
      console.log(`   ${index + 1}. ${indic.name} - 类型: ${indic.type}`);
    });
    
    console.log('\n');
    
    // 测试2：搜索指标
    console.log('2. 测试：搜索指标...');
    const searchResults = await TradingView.searchIndicator('MACD');
    
    console.log(`   结果：找到 ${searchResults.length} 个指标`);
    console.log('   指标类型分布：');
    
    // 统计不同类型的指标数量
    const accessTypes = {};
    searchResults.forEach(indic => {
      accessTypes[indic.access] = (accessTypes[indic.access] || 0) + 1;
    });
    
    Object.entries(accessTypes).forEach(([type, count]) => {
      console.log(`   - ${type}: ${count} 个`);
    });
    
    // 显示几个示例指标
    console.log('\n   示例指标：');
    searchResults.slice(0, 5).forEach((indic, index) => {
      console.log(`   ${index + 1}. ${indic.name} - 作者: ${indic.author.username} - 访问类型: ${indic.access}`);
    });
    
    console.log('\n');
    
    // 测试3：获取内置指标
    console.log('3. 测试：获取内置指标...');
    const macdIndicator = await TradingView.getIndicator('STD;MACD');
    
    console.log('   成功获取MACD指标：');
    console.log('   - 名称:', macdIndicator.description);
    console.log('   - 输入参数:', Object.keys(macdIndicator.inputs));
    console.log('   - 输出:', Object.keys(macdIndicator.plots));
    
    console.log('\n');
    
    // 测试4：创建客户端
    console.log('4. 测试：创建客户端...');
    const client = new TradingView.Client({
      token: process.env.SESSION,
      signature: process.env.SIGNATURE,
    });
    
    console.log('   ✅ 客户端创建成功');
    console.log('   - 连接状态:', client.isOpen ? '已连接' : '未连接');
    console.log('   - 登录状态:', client.isLogged ? '已登录' : '未登录');
    
    // 关闭客户端
    client.end();
    
    console.log('\n✅ 所有测试完成');
    console.log('\nℹ️  后续步骤：');
    console.log('1. 在.env文件中设置有效的SESSION和SIGNATURE变量');
    console.log('2. 如果您有仅限邀请的指标，请使用正确的关键词搜索');
    console.log('3. 您可以修改此脚本以测试特定功能');
    
  } catch (error) {
    console.error('❌ 测试过程中发生错误：');
    console.error('   错误类型:', error.constructor.name);
    console.error('   错误信息:', error.message);
    
    // 提供错误分析和解决建议
    console.error('\n🔍 错误分析：');
    
    if (error.message.includes('Wrong credentials')) {
      console.error('- 您的会话信息可能已过期或无效');
      console.error('- 请重新获取sessionid和sessionid_sign cookies');
    } else if (error.message.includes('Inexistent or unsupported indicator')) {
      console.error('- 指标可能不存在或不支持');
      console.error('- 请检查指标ID是否正确');
    } else if (error.message.includes('401')) {
      console.error('- 认证失败：您的会话信息可能无效');
    } else if (error.message.includes('403')) {
      console.error('- 权限不足：您可能没有访问该资源的权限');
    } else {
      console.error('- 其他错误：', error.message);
    }
    
    console.error('\n💡 解决建议：');
    console.error('1. 确保您已登录TradingView网站');
    console.error('2. 重新获取最新的sessionid和sessionid_sign cookies');
    console.error('3. 确保您有访问相关指标的权限');
    console.error('4. 检查您的网络连接是否正常');
  }
}

// 运行简化测试
simpleTest();
