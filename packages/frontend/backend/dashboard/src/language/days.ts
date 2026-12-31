/**
 * Days with their name in words. Numbers keep the Austrian form in both
 * languages (31.12.2026), so that nobody mixes up day and month. Pure.
 */

const DAYS: Record<string, string> = {
  Montag: "Monday",
  Dienstag: "Tuesday",
  Mittwoch: "Wednesday",
  Donnerstag: "Thursday",
  Freitag: "Friday",
  Samstag: "Saturday",
  Sonntag: "Sunday",
  Mo: "Mon",
  Di: "Tue",
  Mi: "Wed",
  Do: "Thu",
  Fr: "Fri",
  Sa: "Sat",
  So: "Sun",
};

const MONTHS: Record<string, string> = {
  Jänner: "January",
  Januar: "January",
  Februar: "February",
  Feber: "February",
  März: "March",
  April: "April",
  Mai: "May",
  Juni: "June",
  Juli: "July",
  August: "August",
  September: "September",
  Oktober: "October",
  November: "November",
  Dezember: "December",
  Jän: "Jan",
  Jan: "Jan",
  Feb: "Feb",
  Mär: "Mar",
  Apr: "Apr",
  Jun: "Jun",
  Jul: "Jul",
  Aug: "Aug",
  Sep: "Sep",
  Sept: "Sep",
  Okt: "Oct",
  Nov: "Nov",
  Dez: "Dec",
};

const AROUND: Record<string, string> = {
  heute: "today",
  Heute: "Today",
  morgen: "tomorrow",
  Morgen: "Tomorrow",
  gestern: "yesterday",
  Gestern: "Yesterday",
  am: "on",
  um: "at",
  bis: "to",
  und: "and",
  Uhr: "",
};

const WORDS = new Map(Object.entries({ ...DAYS, ...MONTHS, ...AROUND }));
const WORD = /[A-Za-zÄÖÜäöüß]+/g;

/**
 * „Montag, 4. Jänner 2027, 08:00 Uhr“ becomes „Monday, 4 January 2027,
 * 08:00“. A text with any other word in it stays exactly as it is.
 */
export function translateDays(text: string): string {
  const words = text.match(WORD);
  if (!words?.every((word) => WORDS.has(word))) return text;
  return (
    text
      .replace(/(\d)\. (?=[A-Za-zÄÖÜäöüß])/g, "$1 ")
      // „Mo.“ has a dot, „Mon“ has none; „Mai.“ at an end keeps it.
      .replace(
        /([A-Za-zÄÖÜäöüß]+)(\.?)/g,
        (_whole, word: string, dot: string) =>
          `${WORDS.get(word)}${word.length > 4 ? dot : ""}`
      )
      .replace(/ +(?= |$|[,;.)])/g, "")
  );
}
