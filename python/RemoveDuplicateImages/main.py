import os
import cv2
import sys
import numpy as np

def get_image_hash(image_path):
    img = cv2.imread(image_path)
    if img is None:  # 不是图片的文件，例如.DS_Store
        return None
    img = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    img = cv2.resize(img, (8, 8), interpolation=cv2.INTER_AREA)
    mean = np.mean(img)
    img = img > mean
    return img.flatten()

def hamming_distance(hash1, hash2):
    return np.count_nonzero(hash1 != hash2)

def deleteSimilarImagesInSequence(folder_path,absValue):
  # 每张图片只读取并计算一次hash
  images = []
  for name in sorted(os.listdir(folder_path)):
    image_path = os.path.join(folder_path, name)
    image_hash = get_image_hash(image_path)
    if image_hash is not None:
      images.append((image_path, image_hash))

  while images:
    # 取出第一张作为保留的图片，删除后面与它相似的图片
    _, select_image_hash = images.pop(0)
    remaining = []
    for image_path, image_hash in images:
      if hamming_distance(select_image_hash, image_hash) < absValue:
        os.remove(image_path)
      else:
        remaining.append((image_path, image_hash))
    images = remaining

if __name__ == "__main__":
  # sys.argv[0] 获取的是脚本的名称
  folder_path = sys.argv[1]
  absValue = int(sys.argv[2])
  # folder_path = "h:\\github\\electron-vite-tools\\command\\2024-04-17-15-17-44\\000246533"
  deleteSimilarImagesInSequence(folder_path,absValue)