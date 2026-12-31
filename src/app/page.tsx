import React from "react"
import { NavMenu } from "@/components/ui/nav-menu"
import { LearningChat } from "@/components/learning-chat"

export default function Homepage() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-night">
      <NavMenu />

      <main className="mx-auto flex min-h-0 w-full max-w-[1240px] flex-1 flex-col px-4 pb-4 sm:px-6 sm:pb-6">
        <div className="mb-4 flex shrink-0 flex-col gap-1 md:mb-5 md:flex-row md:items-end md:justify-between md:gap-6">
          <div className="min-w-0">
            <p className="eyebrow hidden sm:block">Learn</p>
            <h1 className="text-[23px] leading-[1.15] tracking-[-0.02em] text-cream sm:mt-1.5 sm:text-[32px] md:text-[36px]">
              What do you want to learn?
            </h1>
          </div>
          <p className="hidden max-w-[360px] text-[14px] leading-[1.55] text-stone md:block">
            No catalog. Say your goal in your own words. The teacher builds a
            short path, one idea at a time.
          </p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <LearningChat />
        </div>
      </main>
    </div>
  )
}
