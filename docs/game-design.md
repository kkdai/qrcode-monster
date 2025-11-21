# QR Code Monster - 游戏设计文档

## 游戏概述

QR Code Monster 是一个基于 QR Code 扫描的怪物收集与对战 Web 游戏。玩家通过扫描现实世界中的 QR Code 来获得独特的怪物，并通过养成和战斗来提升实力。

## 核心玩法循环

```
扫描 QR Code → 获得怪物 → 养成强化 → 自动对战 → 获得金币 → 继续强化/收集
```

## 怪物系统

### 属性类型

四种基础属性：
- 🔥 **火属性** - 高攻击力
- 💧 **水属性** - 高防御力和恢复
- ⚡ **电属性** - 高速度和连击
- 🌿 **木属性** - 平衡型

### 属性相克

```
火 → 克制 → 木 → 克制 → 电 → 克制 → 水 → 克制 → 火
```

- 相克加成：伤害 ×1.5
- 被克减免：伤害 ×0.7

### 稀有度系统

| 稀有度 | 初始属性 | 成长率 | 技能数 | 掉落率 |
|--------|---------|--------|--------|--------|
| 普通   | 50-100  | 1.0x   | 1个    | 60%    |
| 稀有   | 80-150  | 1.2x   | 2个    | 30%    |
| 史诗   | 120-200 | 1.5x   | 3个    | 8%     |
| 传说   | 180-300 | 2.0x   | 4个    | 2%     |

### 怪物属性

每只怪物有以下基础属性：
- **HP (血量)** - 生存能力
- **ATK (攻击力)** - 伤害输出
- **DEF (防御力)** - 减伤能力
- **MP (魔力)** - 技能威力

### 特殊技能

每个怪物根据属性和稀有度拥有 1-4 个特殊技能：

**火属性技能：**
- 烈焰冲击 - 高伤害单体攻击
- 燃烧 - 持续伤害
- 炎爆 - AOE 伤害

**水属性技能：**
- 治愈之泉 - 恢复 HP
- 冰封 - 降低敌人速度
- 水流护盾 - 提升防御

**电属性技能：**
- 连锁闪电 - 连续攻击
- 麻痹 - 概率眩晕
- 充能 - 提升攻击力

**木属性技能：**
- 藤蔓缠绕 - 减少防御
- 光合作用 - 持续恢复
- 种子爆弹 - 延迟爆炸

## QR Code 系统

### 生成机制

**模式 A：扫描任意 QR Code**
- 对 QR 内容进行 SHA-256 哈希
- 根据哈希值生成怪物属性
- 每个 QR Code 只能扫描一次（防重复）

**模式 B：生成专属 QR Code**
- 玩家可生成自己怪物的专属码
- 其他玩家扫描可获得该怪物副本
- 用于分享和交换

### 生成算法

```javascript
function qrToMonster(qrContent) {
  const hash = SHA256(qrContent)
  const seed = parseInt(hash.substring(0, 8), 16)

  return {
    id: hash,
    element: ELEMENTS[seed % 4],
    rarity: calculateRarity(seed),
    baseStats: generateStats(seed, rarity)
  }
}
```

## 战斗系统

### 对战模式

- **挑战 AI** - 练习对战
- **竞技场** - 排位赛（未来功能）
- **BOSS 战** - 特殊挑战（未来功能）

### 战斗机制

- 自动战斗（回合制计算）
- 速度值决定行动顺序
- 属性相克影响伤害
- 最多 30 回合，超时平局

### 伤害计算

```javascript
baseDamage = attacker.ATK - defender.DEF * 0.5
elementBonus = checkElement(attacker, defender)
skillMultiplier = skill.power || 1.0
criticalHit = random() < 0.1 ? 2.0 : 1.0

finalDamage = baseDamage * elementBonus * skillMultiplier * criticalHit
```

### 奖励系统

- 胜利：金币 100-500
- 失败：金币 20-50
- 经验值获得

## 养成系统

### 经验升级

- 战斗获得经验值
- 等级上限：50 级
- 每级提升：HP +10, ATK +5, DEF +3, MP +5

### 怪物进化

- 达到特定等级（20级、40级）
- 进化后外观变化，属性大幅提升
- 可能学会新技能

示例进化链：
```
火球兽 (Lv.1) → 炎龙 (Lv.20) → 焚天凤凰 (Lv.40)
```

### 道具强化

- 使用金币购买强化石
- 随机提升属性 +5~15
- 每只怪物最多强化 10 次

## UI/UX 设计

### 主界面布局

采用底部导航栏设计：
1. 🏠 怪物列表（主页）
2. ⚔️ 战斗模式
3. 📸 扫描 QR（突出显示）
4. 📖 怪物图鉴
5. ⚙️ 设置/商店

### 页面结构

```
/                    → 首页/登录
/scan                → QR 扫描
/monsters            → 怪物列表
/monster/:id         → 怪物详情
/battle              → 对战选择
/battle/arena/:id    → 战斗画面
/shop                → 商店
/pokedex             → 图鉴
/settings            → 设置
```

### 视觉风格

- 卡通风格
- 明亮配色（火红、水蓝、电黄、木绿）
- 流畅动画过渡
- 使用 Emoji 作为怪物图标（初期）

## 技术架构

### 前端

- **框架**: React 18
- **路由**: React Router v6
- **状态管理**: Context API / Zustand
- **样式**: Tailwind CSS
- **QR 扫描**: html5-qrcode
- **动画**: Framer Motion

### 后端

- **运行时**: Node.js
- **框架**: Express
- **数据库**: SQLite3
- **认证**: JWT
- **加密**: crypto (SHA-256)

### API 设计

```
POST   /api/auth/register     # 注册用户
POST   /api/auth/login        # 登录
POST   /api/scan              # 扫描 QR
GET    /api/monsters          # 获取怪物列表
GET    /api/monsters/:id      # 获取怪物详情
PUT    /api/monsters/:id      # 更新怪物
POST   /api/battle            # 发起战斗
GET    /api/battle/:id        # 获取战斗结果
POST   /api/qr/generate       # 生成专属 QR
```

## 数据库设计

### 玩家表 (players)

- id (UUID, PK)
- username (VARCHAR)
- email (VARCHAR)
- password_hash (VARCHAR)
- coins (INTEGER)
- level (INTEGER)
- created_at (TIMESTAMP)

### 怪物表 (monsters)

- id (UUID, PK)
- player_id (UUID, FK)
- qr_hash (VARCHAR, UNIQUE)
- name (VARCHAR)
- element (VARCHAR)
- rarity (VARCHAR)
- level (INTEGER)
- exp (INTEGER)
- hp (INTEGER)
- atk (INTEGER)
- def (INTEGER)
- mp (INTEGER)
- evolution_stage (INTEGER)
- created_at (TIMESTAMP)

### 技能表 (monster_skills)

- monster_id (UUID, FK)
- skill_id (INTEGER)
- skill_level (INTEGER)

### QR 扫描记录 (scanned_qrs)

- qr_hash (VARCHAR, PK)
- player_id (UUID, FK)
- scanned_at (TIMESTAMP)

### 战斗记录 (battles)

- id (UUID, PK)
- player_id (UUID, FK)
- opponent_type (VARCHAR)
- result (VARCHAR)
- coins_earned (INTEGER)
- exp_earned (INTEGER)
- created_at (TIMESTAMP)

## MVP 功能范围

### 必须有（Phase 1-3）

- ✅ QR 扫描与怪物生成
- ✅ 怪物列表展示
- ✅ 怪物详情查看
- ✅ 基础属性系统
- ✅ 简单 AI 战斗
- ✅ 经验升级系统

### 可以有（Phase 4-5）

- 怪物进化
- 道具强化
- 商店系统
- 图鉴系统
- 战斗动画

### 未来扩展

- 多人 PVP
- 排行榜
- 好友系统
- 怪物交换
- 特殊活动怪物
- 成就系统

## 开发里程碑

- **Week 1**: 项目搭建 + QR 扫描
- **Week 2**: 怪物系统 + 数据库
- **Week 3**: 战斗系统 + UI 优化
- **Week 4**: 测试与发布

## 参考资料

- 宝可梦 (Pokemon) - 收集与进化机制
- 炉石传说 (Hearthstone) - 自动战斗机制
- QR Code 标准规范
