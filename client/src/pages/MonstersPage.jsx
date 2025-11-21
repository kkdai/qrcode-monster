function MonstersPage() {
  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">我的怪物</h1>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-600">金币:</span>
          <span className="font-bold text-yellow-600">1234</span>
        </div>
      </div>

      <div className="card">
        <p className="text-gray-600 text-center py-8">
          还没有怪物，快去扫描 QR Code 吧！
        </p>
      </div>
    </div>
  )
}

export default MonstersPage
