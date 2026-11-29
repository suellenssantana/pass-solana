export type CuratedEventContent = {
  slug: string;
  title: string;
  description: string;
  category: string;
  city: string;
  country: string;
  venue: string | null;
  startsAt: string;
  dateLabel: string;
  imageUrl: string;
  officialUrl: string;
};

export const curatedEventContent: CuratedEventContent[] = [
  {
    slug: "art-basel-miami-beach-2026",
    title: "Art Basel Miami Beach 2026",
    description: "Explore modern and contemporary art from galleries around the world at Miami Beach's annual art fair. Check the organizer's site for opening hours, admission details, and the latest program.",
    category: "Art",
    city: "Miami Beach",
    country: "United States",
    venue: "Miami Beach Convention Center",
    startsAt: "2026-12-04T12:00:00.000Z",
    dateLabel: "December 4-6, 2026",
    imageUrl: "https://images.unsplash.com/photo-1577083552431-6e5fd01aa342?auto=format&fit=crop&w=1200&q=85",
    officialUrl: "https://www.artbasel.com/miami-beach",
  },
  {
    slug: "ces-2027",
    title: "CES 2027",
    description: "See product launches and demonstrations across consumer technology, mobility, AI, and connected living at the Consumer Technology Association's annual show.",
    category: "Conference",
    city: "Las Vegas",
    country: "United States",
    venue: null,
    startsAt: "2027-01-06T12:00:00.000Z",
    dateLabel: "January 6-9, 2027",
    imageUrl: "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=1200&q=85",
    officialUrl: "https://www.ces.tech/",
  },
  {
    slug: "sxsw-2027",
    title: "SXSW 2027",
    description: "A week in Austin where technology, film and television, music, and creative culture meet through talks, screenings, showcases, and city-wide events.",
    category: "Community",
    city: "Austin",
    country: "United States",
    venue: null,
    startsAt: "2027-03-15T12:00:00.000Z",
    dateLabel: "March 15-21, 2027",
    imageUrl: "https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?auto=format&fit=crop&w=1200&q=85",
    officialUrl: "https://www.sxsw.com/",
  },
  {
    slug: "consensus-miami-2027",
    title: "Consensus Miami 2027",
    description: "CoinDesk's annual gathering for digital assets, tokenization, fintech, and the people shaping the future of the internet economy.",
    category: "Web3",
    city: "Miami Beach",
    country: "United States",
    venue: "Miami Beach Convention Center",
    startsAt: "2027-05-04T12:00:00.000Z",
    dateLabel: "May 4-6, 2027",
    imageUrl: "https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=85",
    officialUrl: "https://consensus.coindesk.com/",
  },
  {
    slug: "tomorrowland-belgium-2027",
    title: "Tomorrowland Belgium 2027",
    description: "Two festival weekends in Boom, Belgium, bringing electronic music artists and fans together for a large-scale celebration of music and production.",
    category: "Music",
    city: "Boom",
    country: "Belgium",
    venue: "De Schorre",
    startsAt: "2027-07-16T12:00:00.000Z",
    dateLabel: "July 16-18 and July 23-25, 2027",
    imageUrl: "https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1200&q=85",
    officialUrl: "https://belgium.tomorrowland.com/en/welcome/",
  },
  {
    slug: "solana-breakpoint-2027",
    title: "Solana Breakpoint 2027",
    description: "Three days for Solana builders, founders, creators, and investors, with talks and community gatherings in San Francisco.",
    category: "Web3",
    city: "San Francisco",
    country: "United States",
    venue: "Pier 48",
    startsAt: "2027-09-08T12:00:00.000Z",
    dateLabel: "September 8-10, 2027",
    imageUrl: "https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=85",
    officialUrl: "https://solana.com/breakpoint",
  },
];

export function getCuratedEventListings() {
  return curatedEventContent.map(event => ({
    ...event,
    id: `curated-${event.slug}`,
    startsAt: new Date(event.startsAt).toISOString(),
    currency: "USD",
    priceMinor: 0,
    capacity: 0,
    sold: 0,
    chainEventId: null,
    organizer: { wallet: null },
  }));
}
