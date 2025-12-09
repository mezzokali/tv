# TradingView API - 仅限邀请指标使用指南

本指南将详细介绍如何使用TradingView API获取和使用仅限邀请的指标数据。

## 什么是仅限邀请的指标？

仅限邀请的指标是TradingView上的一种特殊类型指标，其`access`属性值为`invite_only`。这些指标：
- 只能通过指标作者的邀请才能使用
- 通常不公开提供给所有TradingView用户
- 可能包含高级策略或专有算法

## 准备工作

### 1. 获取用户会话信息

要访问仅限邀请的指标，您需要获取您的TradingView用户会话信息：

1. 登录TradingView网站
2. 打开浏览器开发者工具（按F12）
3. 切换到"应用程序"或"存储"选项卡
4. 找到"Cookies" > "https://www.tradingview.com"
5. 复制以下两个cookie的值：
   - `sessionid`
   - `sessionid_sign`（可选，但建议提供）

### 2. 安装API库

```bash
npm i @mathieuc/tradingview
```

## 使用流程

### 1. 登录/身份验证

使用您的会话信息初始化API客户端：

```javascript
const TradingView = require('@mathieuc/tradingview');

// 从环境变量或安全存储中获取会话信息
const SESSION = process.env.TRADINGVIEW_SESSION;
const SIGNATURE = process.env.TRADINGVIEW_SIGNATURE;

// 创建已登录的客户端
const client = new TradingView.Client({
  token: SESSION,
  signature: SIGNATURE,
});
```

### 2. 获取用户的私人指标列表

使用`getPrivateIndicators`方法获取用户已保存的所有私人指标，包括仅限邀请的指标：

```javascript
async function getAllPrivateIndicators() {
  try {
    const indicList = await TradingView.getPrivateIndicators(SESSION, SIGNATURE);

    console.log(`找到 ${indicList.length} 个私人指标：`);
    indicList.forEach(indic => {
      console.log(`- ${indic.name} (${indic.id}) - 访问类型: ${indic.access}`);
    });

    return indicList;
  } catch (error) {
    console.error('获取私人指标失败:', error);
  }
}

// 调用函数
getAllPrivateIndicators();
```

### 3. 搜索特定的仅限邀请指标

使用`searchIndicator`方法搜索特定指标，并检查其访问类型：

```javascript
async function searchInviteOnlyIndicator(keyword) {
  try {
    const results = await TradingView.searchIndicator(keyword);

    const inviteOnlyIndicators = results.filter(indic =>
      indic.access === 'invite_only'
    );

    console.log(`找到 ${inviteOnlyIndicators.length} 个仅限邀请指标：`);
    inviteOnlyIndicators.forEach(indic => {
      console.log(`- ${indic.name} (${indic.id}) - 作者: ${indic.author.username}`);
    });

    return inviteOnlyIndicators;
  } catch (error) {
    console.error('搜索指标失败:', error);
  }
}

// 调用函数
searchInviteOnlyIndicator('My Invite Only Indicator');
```

### 4. 获取完整的指标信息

使用`getIndicator`方法获取指标的完整信息，包括Pine Script代码和参数：

```javascript
async function getIndicatorDetails(indicatorId, version = 'last') {
  try {
    const indicator = await TradingView.getIndicator(
      indicatorId,
      version,
      SESSION,
      SIGNATURE
    );

    console.log('指标名称:', indicator.description);
    console.log('指标版本:', indicator.pineVersion);
    console.log('指标输入参数:', Object.keys(indicator.inputs));
    console.log('指标输出:', Object.keys(indicator.plots));

    return indicator;
  } catch (error) {
    console.error('获取指标详情失败:', error);
  }
}

// 调用函数
getIndicatorDetails('PUB;XXXXXXXXXXXXXXXXXXXXX');
```

### 5. 在图表上使用仅限邀请指标

将指标添加到图表并获取实时数据：

```javascript
async function useInviteOnlyIndicatorOnChart(symbol, indicatorId) {
  try {
    // 创建图表会话
    const chart = new client.Session.Chart();

    // 设置市场和时间框架
    chart.setMarket(symbol, {
      timeframe: '1D',
    });

    // 获取指标详情
    const privateIndic = await TradingView.getIndicator(
      indicatorId,
      'last',
      SESSION,
      SIGNATURE
    );

    console.log('加载指标', privateIndic.description, '...');

    // 创建指标实例
    const indicator = new chart.Study(privateIndic);

    // 指标准备就绪时的回调
    indicator.onReady(() => {
      console.log('指标已加载！');
    });

    // 指标数据更新时的回调
    indicator.onUpdate(() => {
      console.log('最新数据:', indicator.periods);
    });

  } catch (error) {
    console.error('使用指标失败:', error);
  }
}

// 调用函数
useInviteOnlyIndicatorOnChart('BINANCE:BTCEUR', 'PUB;XXXXXXXXXXXXXXXXXXXXX');
```

### 授权错误说明

当你尝试在图表上使用你没有权限访问的仅限邀请指标时，可能会遇到以下错误：

```
study_not_auth:Script@tv-scripting-684 undefined
```

这表示你需要获得指标作者的邀请才能使用该指标。如果你收到这个错误，你应该：

1. 联系指标作者，请求获得使用邀请
2. 检查你的TradingView账户是否已经被授权使用该指标
3. 确保你的会话信息（SESSION和SIGNATURE）是最新的

### 查看指标详情（无需授权）

即使你没有权限在图表上使用仅限邀请的指标，你仍然可以查看其基本信息和元数据：

```javascript
// 获取指标详情
const indicatorDetails = await TradingView.getIndicator(indicatorId, 'last', SESSION, SIGNATURE);

console.log('指标名称:', indicatorDetails.description);
console.log('Pine版本:', indicatorDetails.pineVersion);
console.log('输入参数:', Object.keys(indicatorDetails.inputs));
console.log('输出变量:', Object.keys(indicatorDetails.plots));
```

### 6. 管理指标权限（如果您是指标作者）

使用`PinePermManager`管理谁可以访问您的仅限邀请指标：

```javascript
const { PinePermManager } = require('@mathieuc/tradingview');

async function manageIndicatorPermissions() {
  try {
    // 创建权限管理器实例
    const manager = new PinePermManager(
      SESSION,
      SIGNATURE,
      'PUB;XXXXXXXXXXXXXXXXXXXXX' // 您的指标ID
    );

    // 获取授权用户列表
    const users = await manager.getUsers();
    console.log('当前授权用户:', users);

    // 添加新用户
    const result = await manager.addUser('username_to_invite');
    console.log('添加用户结果:', result);

    // 设置用户访问期限
    const expirationDate = new Date(Date.now() + 30 * 24 * 3600000); // 30天后
    await manager.modifyExpiration('username_to_invite', expirationDate);
    console.log('已设置用户访问期限');

    // 移除用户
    // await manager.removeUser('username_to_remove');

  } catch (error) {
    console.error('管理权限失败:', error);
  }
}

// 调用函数
manageIndicatorPermissions();
```

## 关键注意事项

1. **会话安全**：不要在代码中硬编码您的会话信息，使用环境变量或安全存储
2. **会话过期**：TradingView会话可能会过期，需要定期更新
3. **权限验证**：确保您有权访问要使用的仅限邀请指标
4. **API限制**：遵守TradingView的使用条款和API限制
5. **错误处理**：实现适当的错误处理，特别是网络和权限错误

## 示例文件

库中提供了相关示例文件：
- `examples/AllPrivateIndicators.js` - 获取所有私人指标
- `examples/PinePermManage.js` - 管理指标权限
- `examples/UserLogin.js` - 用户登录示例

## 常见问题

### Q: 如何获取我的会话ID和签名？
A: 登录TradingView后，在浏览器开发者工具的Cookies部分查找`sessionid`和`sessionid_sign`。

### Q: 为什么我无法访问某个仅限邀请指标？
A: 确保您已被指标作者邀请，并且您的会话信息有效。

### Q: 我的会话过期了怎么办？
A: 重新登录TradingView，更新您的会话信息。

### Q: 我可以同时使用多少个指标？
A: 库支持无限同时指标，但TradingView服务器可能有自己的限制。

---

通过遵循本指南，您应该能够成功获取和使用TradingView上的仅限邀请指标数据。如果您遇到任何问题，请参考库的文档和示例文件，或在GitHub上提交问题。
