import { SkyStars } from "@/components/scene/SkyStars";

/* The valley the Enter button dives into: the project's illustration, with the reindeer and sleigh crossing the sky. */
export function StoryScene() {
  return (
    <>
      <div className="stocking-scene valley" aria-hidden="true" />
      <SkyStars seed={2412} />
      <img className="stocking-flight" src="/scene/santa-sleigh.webp" alt="" width={720} height={240} />
    </>
  );
}
