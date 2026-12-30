"""Pack bark albedo, ambient occlusion and relief for ground-level trees."""
from surface import photos,compile
TILES=['bark_brown_02','jolcham_oak_bark_01','tree_bark_03','mossy_rock']
if __name__=='__main__':
    photos(TILES)
    compile(TILES,'bark','bark-relief')
