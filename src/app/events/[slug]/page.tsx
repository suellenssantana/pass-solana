import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, CalendarDays, Compass, MapPin, Ticket } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { curatedEventContent } from "@/lib/curated-events";
import "../event-page.css";

export const dynamic = "force-dynamic";

type EventPageProps = { params: Promise<{ slug: string }> };

export default async function EventDetailsPage({ params }: EventPageProps) {
  const { slug } = await params;
  const curated = curatedEventContent.find(event => event.slug === slug);
  const event = curated ?? (process.env.DATABASE_URL
    ? await prisma.event.findFirst({
      where: { slug, status: "PUBLISHED" },
      select: {
        slug: true, title: true, description: true, category: true, city: true,
        country: true, venue: true, startsAt: true, dateLabel: true, imageUrl: true,
        officialUrl: true, priceMinor: true, currency: true, chainEventId: true,
      },
    })
    : null);

  if (!event) notFound();

  const dateLabel = "dateLabel" in event && event.dateLabel
    ? event.dateLabel
    : new Date(event.startsAt).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });
  const location = [event.venue, event.city, event.country].filter(Boolean).join(" | ");

  return (
    <main className="event-page">
      <header className="event-page-header">
        <Link href="/" className="event-page-brand"><Ticket size={18} /> pass<span>.</span></Link>
        <Link href="/#explore" className="event-page-back"><ArrowLeft size={15} /> Explore events</Link>
      </header>
      <article className="event-detail">
        <img className="event-detail-cover" src={event.imageUrl} alt="" />
        <div className="event-detail-content">
          <div className="event-detail-eyebrow">{event.category}{curated ? " | CURATED EVENT" : ""}</div>
          <h1>{event.title}</h1>
          <p className="event-detail-description">{event.description}</p>
          <div className="event-detail-facts">
            <p><CalendarDays size={17} /><span><small>DATE</small>{dateLabel}</span></p>
            <p><MapPin size={17} /><span><small>LOCATION</small>{location}</span></p>
            <p><Compass size={17} /><span><small>DISCOVERY</small>Official event information</span></p>
          </div>
          {event.officialUrl && (
            <div className="event-detail-ticket-notice">
              <strong>Tickets are not sold by PASS</strong>
              <p>Availability, prices, schedules, and valid admission are managed by the event organizer. This page is for discovery only.</p>
            </div>
          )}
          {event.officialUrl ? (
            <a className="event-detail-official-link" href={event.officialUrl} target="_blank" rel="noopener noreferrer">
              Visit official event site <ArrowUpRight size={17} />
            </a>
          ) : (
            <Link className="event-detail-official-link" href="/#explore">
              Return to PASS events <ArrowUpRight size={17} />
            </Link>
          )}
          {event.officialUrl && <small className="event-detail-source">Official organizer link. PASS is not affiliated with this event.</small>}
        </div>
      </article>
    </main>
  );
}
