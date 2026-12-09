import { Composition } from "remotion";
import { PixDonePromo } from "./PixDonePromo";
import { PixDonePromoEN } from "./PixDonePromoEN";
import { PixDonePH, PH_DURATION, PH_FPS } from "./PixDonePH";

// 縦型 9:16 (TikTok / X / Instagram Reels 対応)
const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;
const DURATION_SEC = 20;

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="PixDonePromo"
        component={PixDonePromo}
        durationInFrames={DURATION_SEC * FPS}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
      <Composition
        id="PixDonePromoEN"
        component={PixDonePromoEN}
        durationInFrames={DURATION_SEC * FPS}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
      {/* Product Hunt 用 (YouTube) */}
      <Composition id="PixDonePH-Landscape" component={PixDonePH} durationInFrames={PH_DURATION} fps={PH_FPS} width={1920} height={1080} />
      <Composition id="PixDonePH-Portrait" component={PixDonePH} durationInFrames={PH_DURATION} fps={PH_FPS} width={1080} height={1920} />
    </>
  );
};
