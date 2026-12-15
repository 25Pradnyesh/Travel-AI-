export interface HeroPhoto {
  id: string;
  name: string;
  location: string;
  src: string;
  alt: string;
  width: number;
  height: number;
  objectPosition?: string;
}

// Photos: Unsplash (Unsplash License). 2000px WebP; next/image runs unoptimized, so these are served as-is.
export const HERO_PHOTOS: HeroPhoto[] = [
  {
    id: 'norwegian-fjords',
    name: 'Geirangerfjord',
    location: 'Sunnmøre, Norway',
    src: '/photos/norwegian-fjords.webp',
    alt: 'Waterfall pouring into the deep blue Geirangerfjord between steep green mountains',
    width: 2000,
    height: 1332,
    objectPosition: 'center 55%',
  },
  {
    id: 'faroe-islands',
    name: 'Múlafossur Waterfall',
    location: 'Gásadalur, Faroe Islands',
    src: '/photos/faroe-islands.webp',
    alt: 'Waterfall dropping off green sea cliffs into the North Atlantic at Gásadalur',
    width: 2000,
    height: 1126,
  },
  {
    id: 'jeju-island',
    name: 'Seongsan Ilchulbong',
    location: 'Jeju Island, South Korea',
    src: '/photos/jeju-island.webp',
    alt: 'Sunrise behind the Seongsan Ilchulbong crater rising from the sea beside a coastal town',
    width: 2000,
    height: 1126,
  },
  {
    id: 'ladakh-himalayas',
    name: 'Himalayan Lake',
    location: 'Ladakh, India',
    src: '/photos/ladakh-himalayas.webp',
    alt: 'Bare Himalayan mountains mirrored in a still high-altitude lake under a blue sky',
    width: 2000,
    height: 1334,
  },
  {
    id: 'moorea-island',
    name: 'Moorea Lagoon',
    location: 'Moorea, French Polynesia',
    src: '/photos/moorea-island.webp',
    alt: 'Turquoise lagoon and palm-lined shore seen from a green hillside on Moorea',
    width: 2000,
    height: 1500,
    objectPosition: 'center 60%',
  },
  {
    id: 'paris-eiffel',
    name: 'Eiffel Tower & Seine',
    location: 'Paris, France',
    src: '/photos/paris-eiffel.webp',
    alt: 'Eiffel Tower at dusk above the Seine under a soft pink sky',
    width: 2000,
    height: 1330,
  },
  {
    id: 'rio-de-janeiro',
    name: 'Sugarloaf Mountain',
    location: 'Rio de Janeiro, Brazil',
    src: '/photos/rio-de-janeiro.webp',
    alt: 'Aerial view of Sugarloaf Mountain and Botafogo Bay at sunrise in Rio de Janeiro',
    width: 2000,
    height: 1334,
  },
  {
    id: 'swiss-alps',
    name: 'Swiss Alps',
    location: 'Switzerland',
    src: '/photos/swiss-alps.webp',
    alt: 'Snow-dusted Alpine peaks above green meadows and a small mountain lake',
    width: 2000,
    height: 1334,
  },
  {
    id: 'arctic-aurora',
    name: 'Northern Lights',
    location: 'Arctic Norway',
    src: '/photos/arctic-aurora.webp',
    alt: 'Green aurora borealis reflected in a calm Arctic lake at night',
    width: 2000,
    height: 1110,
  },
  {
    id: 'elephants-river',
    name: 'Elephants at the River',
    location: 'Wildlife reserve',
    src: '/photos/elephants-river.webp',
    alt: 'Herd of elephants drinking at a wide river under a clear sky',
    width: 2000,
    height: 1340,
    objectPosition: 'center 70%',
  },
];
