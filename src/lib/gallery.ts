export interface GalleryImage {
  id: string
  name: string
  src: string
}

const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`

export const GALLERY: GalleryImage[] = [
  { id: 'dunes', name: 'Dunas', src: `${base}gallery/dunes.svg` },
  { id: 'horizon', name: 'Horizonte', src: `${base}gallery/horizon.svg` },
  { id: 'grid', name: 'Malha', src: `${base}gallery/grid.svg` },
  { id: 'forest', name: 'Floresta', src: `${base}gallery/forest.svg` },
  { id: 'dusk', name: 'Crepúsculo', src: `${base}gallery/dusk.svg` },
  { id: 'paper', name: 'Papel', src: `${base}gallery/paper.svg` },
]
