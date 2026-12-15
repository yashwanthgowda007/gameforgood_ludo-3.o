export const starters = [
  { id: 'fox', name: 'Pip', icon: '🦊', color: 'Coral', hex: '#ff8d79' },
  { id: 'panda', name: 'Milo', icon: '🐼', color: 'Mint', hex: '#88dfbc' },
  { id: 'bear', name: 'Sunny', icon: '🐻', color: 'Gold', hex: '#ffd37d' },
  { id: 'rabbit', name: 'Luna', icon: '🐰', color: 'Sky', hex: '#8ac2ff' },
]

export const starter = (id) => starters.find((avatar) => avatar.id === id) ?? starters[0]
