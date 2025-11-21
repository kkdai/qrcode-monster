# QR Code Monster

一个基于 QR Code 扫描的怪物收集与对战 Web 游戏。

## 游戏特色

- 扫描任意 QR Code 生成独特怪物
- 四种属性：火、水、电、木
- 收集、养成、对战系统
- 怪物进化与强化

## 技术栈

**前端**
- React 18
- React Router
- Tailwind CSS
- html5-qrcode

**后端**
- Node.js + Express
- SQLite3
- JWT 认证

## 项目结构

```
qrcode-monster/
├── client/          # React 前端
├── server/          # Node.js 后端
└── docs/            # 项目文档
```

## 开发指南

### 安装依赖

```bash
# 安装前端依赖
cd client
npm install

# 安装后端依赖
cd ../server
npm install
```

### 启动开发服务器

```bash
# 启动后端 (端口 3001)
cd server
npm run dev

# 启动前端 (端口 3000)
cd client
npm start
```

### 构建生产版本

```bash
# 构建前端
cd client
npm run build

# 启动生产服务器
cd ../server
npm start
```

## 游戏玩法

1. **扫描 QR Code** - 获得随机怪物
2. **查看怪物列表** - 管理你的怪物收藏
3. **培养怪物** - 升级、进化、强化
4. **自动战斗** - 挑战 AI 或其他玩家

## 开发计划

- [x] Phase 0: 项目初始化
- [ ] Phase 1: 后端基础架构
- [ ] Phase 2: QR 扫描功能
- [ ] Phase 3: 怪物系统
- [ ] Phase 4: 战斗系统
- [ ] Phase 5: 优化与发布

## License

MIT
