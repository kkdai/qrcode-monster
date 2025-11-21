function SettingsPage() {
  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold mb-4">设置</h1>

      <div className="space-y-4">
        <div className="card">
          <h2 className="font-bold mb-2">🏪 商店</h2>
          <p className="text-sm text-gray-600">购买强化道具、扩展背包</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">✅ 每日任务</h2>
          <p className="text-sm text-gray-600">完成任务获得奖励</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">🏆 成就系统</h2>
          <p className="text-sm text-gray-600">解锁成就获得特殊奖励</p>
        </div>

        <div className="card">
          <h2 className="font-bold mb-2">⚙️ 系统设置</h2>
          <p className="text-sm text-gray-600">音效、语言、账号管理</p>
        </div>
      </div>
    </div>
  )
}

export default SettingsPage
