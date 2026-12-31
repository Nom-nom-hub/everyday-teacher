import React from "react"
import Link from "next/link"
import type { OfficeHoursReview } from "@/lib/advisor"

// The short review opened from Learn's Today card when weekly office hours
// arrive. Built from the real record only. No server call and no new page.
export function OfficeHoursReviewCard({ review }: { review: OfficeHoursReview }) {
  return (
    <div className="mx-auto w-full max-w-[820px] pb-6" data-testid="office-hours-review">
      <section className="panel px-5 py-5 sm:px-7 sm:py-6">
        <p className="eyebrow">Office hours</p>
        <h2 className="mt-1.5 text-[24px] leading-tight text-cream sm:text-[28px]">Your weekly review</h2>
        <p className="mt-1 text-[13px] text-stone">{review.periodLabel}</p>

        <div className="mt-5 space-y-5">
          <div>
            <h3 className="eyebrow">What you did</h3>
            <ul className="mt-2 space-y-1 text-[15px] leading-[1.6] text-cream-muted">
              {review.did.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="eyebrow">What went shaky</h3>
            <ul className="mt-2 space-y-1 text-[15px] leading-[1.6] text-cream-muted">
              {review.shaky.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="eyebrow">What to work on next</h3>
            <ul className="mt-2 space-y-1.5 text-[15px] leading-[1.6] text-cream">
              {review.next.map((line, index) => (
                <li key={index} className="flex gap-2">
                  <span className="text-stone" aria-hidden="true">
                    {index + 1}.
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-6">
          <Link href="/" className="btn-primary min-h-[44px] px-5 text-[14px]">
            Back to Learn
          </Link>
        </div>
      </section>
    </div>
  )
}
