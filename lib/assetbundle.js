// AssetBundle XOR 解密（UnityFS 头还原）
'use strict';

function decryptAssetBundle(fileData) {
  const Key = Buffer.from([0x55, 0x6E, 0x69, 0x74, 0x79, 0x46, 0x53, 0x00, 0x00, 0x00, 0x00, 0x07, 0x35, 0x2E, 0x78, 0x2E]);
  const n = Math.min(Key.length, fileData.length);
  const FileKey = Buffer.alloc(n);
  for (let i = 0; i < n; i++) FileKey[i] = fileData[i] ^ Key[i];
  const Size = Math.min(0x1000 * 8, fileData.length);
  for (let i = 0; i < Size; i++) {
    fileData[i] = fileData[i] ^ FileKey[i % FileKey.length];
  }
  return fileData;
}

module.exports = { decryptAssetBundle };
