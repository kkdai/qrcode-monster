/**
 * 資料庫抽象層介面
 * 所有資料庫實作（SQLite, Firestore）必須實作這個介面
 */
export class DatabaseInterface {
  // ===== Player 操作 =====

  /**
   * 取得玩家資料
   * @param {string} id - 玩家 ID
   * @returns {Promise<Object|null>} 玩家資料
   */
  async getPlayer(id) {
    throw new Error('Not implemented: getPlayer')
  }

  /**
   * 建立玩家
   * @param {Object} data - 玩家資料
   * @returns {Promise<Object>} 建立的玩家資料
   */
  async createPlayer(data) {
    throw new Error('Not implemented: createPlayer')
  }

  /**
   * 更新玩家資料
   * @param {string} id - 玩家 ID
   * @param {Object} data - 要更新的資料
   * @returns {Promise<Object>} 更新後的玩家資料
   */
  async updatePlayer(id, data) {
    throw new Error('Not implemented: updatePlayer')
  }

  /**
   * 增加玩家金幣
   * @param {string} playerId - 玩家 ID
   * @param {number} amount - 金幣數量
   * @returns {Promise<Object>} 更新後的玩家資料
   */
  async addCoins(playerId, amount) {
    throw new Error('Not implemented: addCoins')
  }

  // ===== Monster 操作 =====

  /**
   * 取得怪獸資料
   * @param {string} id - 怪獸 ID
   * @param {string} language - 語言代碼
   * @returns {Promise<Object|null>} 怪獸資料（包含技能）
   */
  async getMonster(id, language = 'zh-TW') {
    throw new Error('Not implemented: getMonster')
  }

  /**
   * 取得玩家的所有怪獸
   * @param {string} playerId - 玩家 ID
   * @param {Object} options - 篩選和排序選項
   * @returns {Promise<Array>} 怪獸列表
   */
  async getMonstersByPlayer(playerId, options = {}) {
    throw new Error('Not implemented: getMonstersByPlayer')
  }

  /**
   * 建立怪獸
   * @param {Object} data - 怪獸資料
   * @returns {Promise<Object>} 建立的怪獸資料
   */
  async createMonster(data) {
    throw new Error('Not implemented: createMonster')
  }

  /**
   * 更新怪獸資料
   * @param {string} id - 怪獸 ID
   * @param {Object} data - 要更新的資料
   * @returns {Promise<Object>} 更新後的怪獸資料
   */
  async updateMonster(id, data) {
    throw new Error('Not implemented: updateMonster')
  }

  // ===== QR Code 操作 =====

  /**
   * 檢查 QR Code 是否已被特定玩家掃描
   * @param {string} qrHash - QR Code 雜湊值
   * @param {string} playerId - 玩家 ID
   * @returns {Promise<boolean>} 是否已被該玩家掃描
   */
  async isQRScanned(qrHash, playerId) {
    throw new Error('Not implemented: isQRScanned')
  }

  /**
   * 記錄 QR Code 掃描
   * @param {string} playerId - 玩家 ID
   * @param {string} qrHash - QR Code 雜湊值
   * @returns {Promise<void>}
   */
  async recordQRScan(playerId, qrHash) {
    throw new Error('Not implemented: recordQRScan')
  }

  // ===== Skill 操作 =====

  /**
   * 取得怪獸的技能列表
   * @param {string} monsterId - 怪獸 ID
   * @param {string} language - 語言代碼
   * @returns {Promise<Array>} 技能列表
   */
  async getSkills(monsterId, language = 'zh-TW') {
    throw new Error('Not implemented: getSkills')
  }

  /**
   * 為怪獸新增技能
   * @param {string} monsterId - 怪獸 ID
   * @param {Array<number>} skillIds - 技能 ID 列表
   * @returns {Promise<void>}
   */
  async addSkillsToMonster(monsterId, skillIds) {
    throw new Error('Not implemented: addSkillsToMonster')
  }

  /**
   * 取得技能翻譯
   * @param {number} skillId - 技能 ID
   * @param {string} language - 語言代碼
   * @returns {Promise<Object>} 翻譯資料
   */
  async getSkillTranslation(skillId, language) {
    throw new Error('Not implemented: getSkillTranslation')
  }

  // ===== Monster Name 操作 =====

  /**
   * 取得怪獸名稱翻譯
   * @param {string} element - 元素類型
   * @param {number} nameIndex - 名稱索引
   * @param {string} language - 語言代碼
   * @returns {Promise<string>} 翻譯的名稱
   */
  async getMonsterName(element, nameIndex, language) {
    throw new Error('Not implemented: getMonsterName')
  }

  // ===== 交易支援 =====

  /**
   * 執行資料庫交易
   * @param {Function} callback - 交易回調函數
   * @returns {Promise<any>} 交易結果
   */
  async runTransaction(callback) {
    throw new Error('Not implemented: runTransaction')
  }

  // ===== 初始化 =====

  /**
   * 初始化資料庫連線
   * @returns {Promise<void>}
   */
  async initialize() {
    // 預設實作：不做任何事
    // 子類別可以覆寫此方法來進行初始化
  }

  /**
   * 關閉資料庫連線
   * @returns {Promise<void>}
   */
  async close() {
    // 預設實作：不做任何事
    // 子類別可以覆寫此方法來關閉連線
  }
}
