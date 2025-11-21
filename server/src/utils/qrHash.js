import crypto from 'crypto'

/**
 * 对 QR Code 内容生成 SHA-256 哈希
 * @param {string} qrContent - QR Code 的内容
 * @returns {string} - SHA-256 哈希值
 */
export function generateQRHash(qrContent) {
  return crypto.createHash('sha256').update(qrContent).digest('hex')
}

/**
 * 根据哈希值生成伪随机数（0-1）
 * @param {string} hash - 哈希值
 * @param {number} offset - 偏移量
 * @returns {number} - 0-1 之间的随机数
 */
export function hashToRandom(hash, offset = 0) {
  const chunk = hash.substring(offset * 8, (offset + 1) * 8)
  const num = parseInt(chunk, 16)
  return num / 0xFFFFFFFF
}

/**
 * 根据哈希值获取索引
 * @param {string} hash - 哈希值
 * @param {number} max - 最大值（不包含）
 * @param {number} offset - 偏移量
 * @returns {number} - 索引值
 */
export function hashToIndex(hash, max, offset = 0) {
  const random = hashToRandom(hash, offset)
  return Math.floor(random * max)
}
