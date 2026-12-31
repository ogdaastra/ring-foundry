/** Everybody in the story is invented. */
export const PEOPLE = {
  quill: { name: 'Marta Quill', job: 'Director' },
  roke: { name: 'Anselm Roke', job: 'Theory' },
  lund: { name: 'Petra Lund', job: 'Range chief' },
  sack: { name: 'Edvin Sack', job: 'Comptroller' },
  wren: { name: 'Tobias Wren', job: 'Archive' },
  kane: { name: 'Ysolde Kane', job: 'Merrow Institute' },
} as const;
export type PersonId = keyof typeof PEOPLE;
