# QR Code Monster - 开发指南

## 快速开始

### 1. 安装依赖

项目已经安装完成所有依赖，如需重新安装：

```bash
# 安装前端依赖
cd client
npm install

# 安装后端依赖
cd ../server
npm install
```

### 2. 初始化数据库

数据库已初始化完成，如需重置：

```bash
cd server
npm run db:init    # 创建数据库表
npm run db:seed    # 添加种子数据
```

### 3. 启动开发服务器

**方式一：使用两个终端窗口（推荐）**

终端 1 - 启动后端：
```bash
cd server
npm run dev
```
后端将运行在：http://localhost:3001

终端 2 - 启动前端：
```bash
cd client
npm run dev
```
前端将运行在：http://localhost:3000

**方式二：使用后台进程**

```bash
# 后台启动后端
cd server
npm run dev &

# 前台启动前端
cd ../client
npm run dev
```

### 4. 访问应用

- **前端应用：** http://localhost:3000
- **后端API：** http://localhost:3001
- **API健康检查：** http://localhost:3001/api/health

## 项目结构

```
qrcode-monster/
├── client/              # React 前端应用
│   ├── src/
│   │   ├── components/  # 可复用组件
│   │   ├── pages/       # 页面组件
│   │   ├── services/    # API 服务
│   │   ├── utils/       # 工具函数
│   │   └── assets/      # 静态资源
│   └── package.json
│
├── server/              # Node.js 后端 API
│   ├── src/
│   │   ├── controllers/ # 控制器
│   │   ├── models/      # 数据模型
│   │   ├── routes/      # 路由定义
│   │   ├── utils/       # 工具函数
│   │   └── middleware/  # 中间件
│   ├── database/
│   │   ├── init.js      # 数据库初始化
│   │   ├── seed.js      # 种子数据
│   │   └── game.db      # SQLite 数据库文件
│   └── package.json
│
└── docs/                # 项目文档
    ├── game-design.md   # 游戏设计文档
    └── development-guide.md  # 本文档
```

## 可用脚本

### 前端 (client/)

```bash
npm run dev      # 启动开发服务器
npm run build    # 构建生产版本
npm run preview  # 预览生产构建
npm run lint     # 运行 ESLint 检查
npm run lint:fix # 自动修复 ESLint 问题
```

### 后端 (server/)

```bash
npm run dev      # 启动开发服务器（带热重载）
npm start        # 启动生产服务器
npm run db:init  # 初始化数据库
npm run db:seed  # 添加种子数据
```

## 开发工作流

### Phase 1: 后端开发

1. 在 `server/src/controllers/` 创建控制器
2. 在 `server/src/routes/` 定义路由
3. 在 `server/src/models/` 定义数据模型
4. 在 `server/src/index.js` 注册路由

### Phase 2: 前端开发

1. 在 `client/src/pages/` 创建页面组件
2. 在 `client/src/components/` 创建可复用组件
3. 在 `client/src/services/` 创建 API 调用服务
4. 在 `client/src/App.jsx` 配置路由

## API 端点设计

### 认证相关
- `POST /api/auth/register` - 注册用户
- `POST /api/auth/login` - 登录

### 怪物相关
- `GET /api/monsters` - 获取所有怪物
- `GET /api/monsters/:id` - 获取单个怪物
- `PUT /api/monsters/:id` - 更新怪物
- `DELETE /api/monsters/:id` - 删除怪物

### QR 扫描
- `POST /api/scan` - 扫描 QR Code 生成怪物
- `POST /api/qr/generate` - 生成专属 QR Code

### 战斗系统
- `POST /api/battles` - 发起战斗
- `GET /api/battles/:id` - 获取战斗结果
- `GET /api/battles/history` - 获取战斗历史

## 常见问题

### Q: 数据库文件在哪里？
A: `server/database/game.db`

### Q: 如何重置数据库？
A: 删除 `game.db` 文件，然后运行 `npm run db:init` 和 `npm run db:seed`

### Q: 前端无法连接到后端？
A: 检查后端是否在 3001 端口运行，检查 `client/vite.config.js` 中的 proxy 配置

### Q: 修改了后端代码但没有生效？
A: 使用 `npm run dev` 启动后端会自动重载，如果没有，请重启服务器

### Q: 如何查看数据库内容？
A: 使用 SQLite 客户端（如 DB Browser for SQLite）打开 `server/database/game.db`

## 下一步开发任务

按照开发计划，接下来的任务是：

1. ✅ Phase 0: 项目初始化（已完成）
2. 🔄 Phase 1: 实现 QR Code 哈希算法与怪物生成
3. 🔄 Phase 1: 创建基础 API 端点
4. ⏳ Phase 2: 实现前端 QR 扫描功能
5. ⏳ Phase 3: 完善怪物展示页面
6. ⏳ Phase 4: 实现战斗系统
7. ⏳ Phase 5: 优化与测试

## 调试技巧

### 后端调试
```bash
# 查看详细日志
npm run dev

# 测试 API 端点
curl http://localhost:3001/api/health
```

### 前端调试
- 使用浏览器开发者工具
- 查看 Console 输出
- 使用 React DevTools 扩展

## 生产部署

### 构建前端
```bash
cd client
npm run build
# 生成的文件在 client/build/
```

### 启动生产服务器
```bash
cd server
NODE_ENV=production npm start
```

## 贡献指南

1. 创建功能分支
2. 提交代码前运行 lint
3. 编写清晰的 commit 信息
4. 测试所有功能
5. 创建 Pull Request

## 许可证

MIT License
