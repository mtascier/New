export interface Country {
  id: string;
  /** Mean temperature (°C) on day 1. Drops every day: winter is coming. */
  baseTemp: number;
  /** Day/night temperature swing amplitude. */
  dayAmp: number;
  rainChance: number;
  first: string[];
  last: string[];
  towns: string[];
}

export const COUNTRIES: Country[] = [
  {
    id: 'tr', baseTemp: 14, dayAmp: 6, rainChance: 0.3,
    first: ['Mert', 'Elif', 'Can', 'Zeynep', 'Emre', 'Deniz', 'Ece', 'Burak', 'Selin', 'Kerem'],
    last: ['Aydın', 'Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Arslan', 'Koç'],
    towns: ['Karadere', 'Gökçeyurt', 'Sarıkavak', 'Yalıçam', 'Akpınar'],
  },
  {
    id: 'de', baseTemp: 9, dayAmp: 5, rainChance: 0.42,
    first: ['Jonas', 'Lena', 'Felix', 'Mia', 'Lukas', 'Hanna', 'Paul', 'Lea'],
    last: ['Becker', 'Wagner', 'Hoffmann', 'Schulz', 'Koch', 'Richter'],
    towns: ['Altenbrück', 'Weißenfeld', 'Rotheim', 'Kaltenbach'],
  },
  {
    id: 'br', baseTemp: 22, dayAmp: 5, rainChance: 0.45,
    first: ['Lucas', 'Ana', 'Gabriel', 'Júlia', 'Mateus', 'Beatriz', 'Rafael', 'Larissa'],
    last: ['Silva', 'Souza', 'Costa', 'Pereira', 'Almeida', 'Ribeiro'],
    towns: ['Pedra Branca', 'Santa Luzia do Vale', 'Água Funda', 'Rio Claro do Sul'],
  },
  {
    id: 'ca', baseTemp: 6, dayAmp: 6, rainChance: 0.35,
    first: ['Liam', 'Emma', 'Noah', 'Olivia', 'Ethan', 'Chloé', 'Owen', 'Maya'],
    last: ['Tremblay', 'Roy', 'Gagnon', 'MacDonald', 'Wilson', 'Martin'],
    towns: ['Cedar Falls', 'Port Hollis', 'Saint-Rémi', 'Grayhaven'],
  },
  {
    id: 'es', baseTemp: 16, dayAmp: 7, rainChance: 0.22,
    first: ['Pablo', 'Lucía', 'Hugo', 'Martina', 'Diego', 'Sara', 'Álvaro', 'Paula'],
    last: ['García', 'López', 'Martín', 'Sánchez', 'Romero', 'Navarro'],
    towns: ['Villaseca', 'Almenara', 'Puerto Viejo', 'Robledo'],
  },
  {
    id: 'jp', baseTemp: 13, dayAmp: 5, rainChance: 0.38,
    first: ['Haruto', 'Yui', 'Sota', 'Hina', 'Ren', 'Aoi', 'Kaito', 'Mei'],
    last: ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito'],
    towns: ['Minamihara', 'Kawasato', 'Shiraoka', 'Higashiura'],
  },
  {
    id: 'mx', baseTemp: 19, dayAmp: 8, rainChance: 0.25,
    first: ['Santiago', 'Valeria', 'Mateo', 'Camila', 'Emiliano', 'Ximena', 'Regina'],
    last: ['Hernández', 'González', 'Ramírez', 'Flores', 'Torres', 'Morales'],
    towns: ['San Isidro', 'Valle Seco', 'Loma Alta', 'Santa Cruz de Abajo'],
  },
  {
    id: 'gb', baseTemp: 10, dayAmp: 4, rainChance: 0.45,
    first: ['Oliver', 'Amelia', 'Harry', 'Isla', 'George', 'Freya', 'Jack', 'Grace'],
    last: ['Smith', 'Jones', 'Taylor', 'Brown', 'Evans', 'Clarke'],
    towns: ['Ashford Vale', 'Millbrook', 'Stanwick', 'Fenmoor'],
  },
];

export function countryById(id: string): Country {
  return COUNTRIES.find((c) => c.id === id) ?? COUNTRIES[0];
}

export type Profession = 'nurse' | 'mechanic' | 'cook' | 'courier';
export const PROFESSIONS: Profession[] = ['nurse', 'mechanic', 'cook', 'courier'];
