import re

path = 'apps/web/app/organizer/page.tsx'
with open(path, 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Update lucide-react imports
old_lucide = "  Palette,\n  QrCode,\n} from 'lucide-react';"
new_lucide = "  Palette,\n  QrCode,\n  BarChart3,\n  Download,\n  Eye,\n} from 'lucide-react';"
if old_lucide not in content:
    # try CRLF
    old_lucide = "  Palette,\r\n  QrCode,\r\n} from 'lucide-react';"
    new_lucide = "  Palette,\r\n  QrCode,\r\n  BarChart3,\r\n  Download,\r\n  Eye,\r\n} from 'lucide-react';"

assert old_lucide in content, "Could not find lucide import"
content = content.replace(old_lucide, new_lucide, 1)

# 2. Update api imports
old_api = "  SessionClaimItem,\n} from '../../lib/api';"
new_api = "  SessionClaimItem,\n  getEventAnalytics,\n  EventAnalyticsResponse,\n} from '../../lib/api';"
if old_api not in content:
    old_api = "  SessionClaimItem,\r\n} from '../../lib/api';"
    new_api = "  SessionClaimItem,\r\n  getEventAnalytics,\r\n  EventAnalyticsResponse,\r\n} from '../../lib/api';"

assert old_api in content, "Could not find api import"
content = content.replace(old_api, new_api, 1)

# 3. Add state variables
old_state = "  const [claimsMsg, setClaimsMsg] = useState<{ text: string; error?: boolean } | null>(null);"
new_state = """  const [claimsMsg, setClaimsMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Event Analytics Modal State
  const [analyticsEvent, setAnalyticsEvent] = useState<EventItem | null>(null);
  const [analyticsData, setAnalyticsData] = useState<EventAnalyticsResponse | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);"""
if old_state not in content:
    old_state = "  const [claimsMsg, setClaimsMsg] = useState<{ text: string; error?: boolean } | null>(null);\r\n"
    new_state = """  const [claimsMsg, setClaimsMsg] = useState<{ text: string; error?: boolean } | null>(null);\r\n
  // Event Analytics Modal State
  const [analyticsEvent, setAnalyticsEvent] = useState<EventItem | null>(null);
  const [analyticsData, setAnalyticsData] = useState<EventAnalyticsResponse | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);\r\n"""

assert old_state in content, "Could not find claimsMsg state"
content = content.replace(old_state, new_state, 1)

# 4. Add openAnalyticsModal handler
old_handler = "  const handleRevokeClaim = async (claimId: string) => {"
new_handler = """  const openAnalyticsModal = async (ev: EventItem) => {
    setAnalyticsEvent(ev);
    setAnalyticsData(null);
    setAnalyticsError(null);
    setLoadingAnalytics(true);
    try {
      const res = await getEventAnalytics(ev.slug);
      setAnalyticsData(res);
    } catch (err: any) {
      setAnalyticsError(err.message || 'Failed to load event analytics');
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const handleRevokeClaim = async (claimId: string) => {"""
if old_handler not in content:
    old_handler = "  const handleRevokeClaim = async (claimId: string) => {\r\n"
    new_handler = """  const openAnalyticsModal = async (ev: EventItem) => {
    setAnalyticsEvent(ev);
    setAnalyticsData(null);
    setAnalyticsError(null);
    setLoadingAnalytics(true);
    try {
      const res = await getEventAnalytics(ev.slug);
      setAnalyticsData(res);
    } catch (err: any) {
      setAnalyticsError(err.message || 'Failed to load event analytics');
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const handleRevokeClaim = async (claimId: string) => {\r\n"""

assert old_handler in content, "Could not find handleRevokeClaim"
content = content.replace(old_handler, new_handler, 1)

# 5. Add Analytics button on event card
old_btn = """                        <button
                          onClick={() => openClaimsModal(ev)}"""
new_btn = """                        <button
                          onClick={() => openAnalyticsModal(ev)}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"
                          title={t("View event analytics and metrics")}
                        >
                          <BarChart3 size={13} />
                          <span className="hidden sm:inline">{t("Analytics")}</span>
                        </button>

                        <button
                          onClick={() => openClaimsModal(ev)}"""
if old_btn not in content:
    old_btn = """                        <button\r\n                          onClick={() => openClaimsModal(ev)}"""
    new_btn = """                        <button\r\n                          onClick={() => openAnalyticsModal(ev)}\r\n                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"\r\n                          title={t("View event analytics and metrics")}\r\n                        >\r\n                          <BarChart3 size={13} />\r\n                          <span className="hidden sm:inline">{t("Analytics")}</span>\r\n                        </button>\r\n\r\n                        <button\r\n                          onClick={() => openClaimsModal(ev)}"""

assert old_btn in content, "Could not find openClaimsModal button"
content = content.replace(old_btn, new_btn, 1)

# 6. Add Analytics Modal JSX before showAuthModal
old_modal_pos = "      {showAuthModal && ("
modal_jsx = """      {/* Event Analytics Modal */}
      {analyticsEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl my-8 max-h-[90vh] overflow-y-auto text-[#223751]">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#5076AE]/10 flex items-center justify-center text-[#5076AE]">
                  <BarChart3 size={18} />
                </div>
                <div>
                  <h3 className="font-semibold text-base">{t("Event Analytics")}</h3>
                  <p className="text-xs text-gray-500">{analyticsEvent.title}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {analyticsData && (
                  <a
                    href={`${API_BASE}/api/events/${encodeURIComponent(analyticsEvent.slug)}/analytics?format=csv`}
                    download={`${analyticsEvent.slug}-analytics.csv`}
                    className="px-2.5 py-1 text-xs border border-[#223751]/20 hover:bg-gray-50 rounded flex items-center gap-1 transition-colors"
                    title={t("Export CSV Report")}
                  >
                    <Download size={12} />
                    <span className="hidden sm:inline">{t("Export CSV")}</span>
                  </a>
                )}
                <button
                  onClick={() => setAnalyticsEvent(null)}
                  className="p-1 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {loadingAnalytics && (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-gray-500 font-mono">
                <RefreshCw size={20} className="animate-spin text-[#5076AE]" />
                <span>{t("Loading aggregated analytics…")}</span>
              </div>
            )}

            {analyticsError && (
              <div className="my-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle size={16} />
                <span>{analyticsError}</span>
              </div>
            )}

            {analyticsData && (
              <div className="space-y-6 pt-4">
                {/* Metric Cards Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {/* Visits */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Gallery Visits")}</span>
                      <Eye size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.visits.total}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {analyticsData.summary.visits.today} {t("today")}
                    </div>
                  </div>

                  {/* Face Searches */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Face Searches")}</span>
                      <Sparkles size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.searches.attempts}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {analyticsData.summary.searches.matches} {t("matched")} ({analyticsData.summary.searches.completionRate}%)
                    </div>
                  </div>

                  {/* Downloads */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Downloads")}</span>
                      <Download size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.downloads.total}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {t("Photos & ZIP exports")}
                    </div>
                  </div>

                  {/* Photobooth Sessions */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Booth Sessions")}</span>
                      <Camera size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.booth.completedSessions}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {t("Completed strips")}
                    </div>
                  </div>

                  {/* Match Confirmations */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Match Feedback")}</span>
                      <ShieldCheck size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.feedback.confirmationRate}%
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {analyticsData.summary.feedback.confirmed} / {analyticsData.summary.feedback.total} {t("confirmed")}
                    </div>
                  </div>

                  {/* QR Claims */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Session Claims")}</span>
                      <QrCode size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.claims.claimed}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {analyticsData.summary.claims.active} {t("active tokens")}
                    </div>
                  </div>
                </div>

                {/* Daily Activity Breakdown Table */}
                <div>
                  <h4 className="text-xs font-semibold text-[#223751] mb-2 uppercase tracking-wider font-mono">
                    {t("Daily Trends (Past 14 Days)")}
                  </h4>
                  <div className="border border-gray-100 rounded-xl overflow-hidden text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-gray-50 border-b border-gray-100 text-[11px] font-mono text-gray-500">
                        <tr>
                          <th className="py-2 px-3">{t("Date")}</th>
                          <th className="py-2 px-3">{t("Visits")}</th>
                          <th className="py-2 px-3">{t("Searches")}</th>
                          <th className="py-2 px-3">{t("Matches")}</th>
                          <th className="py-2 px-3">{t("Downloads")}</th>
                          <th className="py-2 px-3">{t("Booth")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-mono text-[11px]">
                        {analyticsData.dailyTrends.map((d) => (
                          <tr key={d.date} className="hover:bg-gray-50/50">
                            <td className="py-1.5 px-3 font-sans text-gray-700">{d.date}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.visits}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.searches}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.matches}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.downloads}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.boothSessions}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Privacy & Governance Guarantee Notice */}
                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/60 text-xs text-[#223751] space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-[#5076AE]">
                    <ShieldCheck size={14} />
                    <span>{t("Privacy-First Aggregated Telemetry")}</span>
                  </div>
                  <p className="text-gray-600 leading-relaxed text-[11px]">
                    {analyticsData.definitions.privacyNote}
                  </p>
                </div>
              </div>
            )}

            <div className="pt-4 mt-6 border-t border-gray-100 flex justify-end">
              <button
                type="button"
                onClick={() => setAnalyticsEvent(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-mono text-gray-700"
              >
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}
"""

if old_modal_pos not in content:
    old_modal_pos = "      {showAuthModal && (\r\n"
    modal_jsx = modal_jsx.replace("\n", "\r\n")

assert old_modal_pos in content, "Could not find showAuthModal insertion point"
content = content.replace(old_modal_pos, modal_jsx + old_modal_pos, 1)

with open(path, 'w', encoding='utf-8') as f:
    f.write(content)

print("Successfully updated organizer/page.tsx with Analytics modal and integration!")

