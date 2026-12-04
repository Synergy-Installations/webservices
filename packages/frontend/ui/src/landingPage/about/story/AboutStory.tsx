import Image from "next/image";
import { useMessages, useTranslations } from "next-intl";
import ImageLoader from "../../../shared/utils/image/ImageLoader";

/* eslint-disable-next-line */
export interface AboutStoryProps {}

export const AboutStory = (props: AboutStoryProps) => {
  const t = useTranslations("LandingPage.About.Story");
  const messages = useMessages();
  const paragraphs =
    ((messages as any)?.LandingPage?.About?.Story?.paragraphs as string[]) ||
    [];
  const expertise =
    ((messages as any)?.LandingPage?.About?.Story?.expertise as string[]) || [];
  const signature =
    (messages as any)?.LandingPage?.About?.Story?.signature || {};

  return (
    <section className="py-12 md:py-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid items-start gap-10 md:grid-cols-[1fr_22rem] lg:grid-cols-[1fr_26rem]">
          <div>
            <div className="text-lg text-slate-500">
              <h2 className="h3 text-4xl font-bold font-inter text-slate-800 mb-4">
                {t("title")}
              </h2>
              {paragraphs.map((paragraph: string, index: number) => {
                const isLast = index === paragraphs.length - 1;
                return (
                  <p
                    key={`story-paragraph-${index}`}
                    className={isLast ? "mb-4 font-semibold" : "mb-4"}
                  >
                    {paragraph}
                  </p>
                );
              })}
              {expertise.length > 0 ? (
                <div className="my-8 rounded-2xl border border-synergy-light-grey bg-white p-6">
                  <h3 className="mb-3 text-xl font-bold text-slate-800">
                    {t("expertiseTitle")}
                  </h3>
                  <ul className="space-y-2 text-base text-synergy-dark-grey">
                    {expertise.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span className="text-synergy-light-blue">✓</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-6">
                {signature?.src && (
                  <Image
                    loader={ImageLoader}
                    src={signature.src}
                    width={120}
                    height={32}
                    alt={signature.alt || "Signature"}
                    className=""
                  />
                )}
              </div>
            </div>
          </div>
          {/* Foto Michael Riegler auf der Baustelle – groß rechts neben dem Text */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/michael-riegler-baustelle.webp"
            alt={t("photoAlt")}
            width={900}
            height={675}
            className="w-full rounded-3xl object-cover shadow-lg md:sticky md:top-28"
          />
        </div>
      </div>
    </section>
  );
};

export default AboutStory;
