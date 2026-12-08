export type Locale = "en" | "hi";
const messages: Record<Locale, Record<string, string>> = {
  en: {
    subtitle: "Local account vault · {count} saved", capture: "＋ Capture current", refreshQuota: "Refresh quota",
    scan: "Scan accounts", matrix: "Quota matrix", backup: "Encrypted backup", manage: "Manage accounts",
    saved: "Saved accounts", ready: "READY", missing: "MISSING", noQuota: "Quota not yet recorded",
    empty: "No native credentials saved yet. Sign in through the official Antigravity sign-in flow, then capture the active account.",
    footer: "Quota is read from the active local Antigravity usage command. Other accounts show their last saved snapshot; missing or stale data is never treated as zero. Switching reloads the editor and does not migrate server-side conversations.",
    never: "Never"
  },
  hi: {
    subtitle: "लोकल अकाउंट वॉल्ट · {count} सेव", capture: "＋ मौजूदा अकाउंट सेव करें", refreshQuota: "कोटा रीफ़्रेश करें",
    scan: "अकाउंट स्कैन करें", matrix: "कोटा मैट्रिक्स", backup: "एन्क्रिप्टेड बैकअप", manage: "अकाउंट प्रबंधित करें",
    saved: "सेव किए गए अकाउंट", ready: "तैयार", missing: "अनुपलब्ध", noQuota: "कोटा डेटा उपलब्ध नहीं",
    empty: "अभी कोई नेटिव क्रेडेंशियल सेव नहीं है। आधिकारिक Antigravity साइन-इन से लॉगिन करें, फिर मौजूदा अकाउंट सेव करें।",
    footer: "कोटा सक्रिय लोकल Antigravity usage कमांड से पढ़ा जाता है। अन्य अकाउंट अपना पिछला snapshot दिखाते हैं; अनुपलब्ध या पुराना डेटा कभी शून्य नहीं माना जाता। स्विच करने पर एडिटर reload होता है और सर्वर-साइड बातचीत माइग्रेट नहीं होती।",
    never: "कभी नहीं"
  }
};
export function translate(locale: string, key: string, values: Record<string, string> = {}): string {
  const dictionary = messages[locale === "hi" ? "hi" : "en"];
  return (dictionary[key] ?? messages.en[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? "");
}
