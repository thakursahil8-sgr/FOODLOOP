import React, { useEffect, useState } from 'react';
import { Award, Download, Printer, X } from 'lucide-react';

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function buildCertificateSvg(cert) {
  const issuedDate = cert?.issued_at
    ? new Date(cert.issued_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'Verified';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720" viewBox="0 0 1080 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f7fbf0"/>
      <stop offset="100%" stop-color="#e8f3d6"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="720" fill="url(#bg)"/>
  <rect x="28" y="28" width="1024" height="664" rx="22" fill="#ffffff" stroke="#173611" stroke-width="4"/>
  <rect x="44" y="44" width="992" height="632" rx="16" fill="none" stroke="#8ad82d" stroke-width="2" stroke-dasharray="8 6"/>
  <rect x="380" y="72" width="320" height="36" rx="18" fill="#173611"/>
  <text x="540" y="96" font-family="Georgia, serif" font-size="16" font-weight="bold" fill="#ccf44a" text-anchor="middle" letter-spacing="2">FOODLOOP IMPACT AWARD</text>
  <text x="540" y="168" font-family="Georgia, serif" font-size="42" font-weight="bold" fill="#14270f" text-anchor="middle">Certificate of Food Rescue Excellence</text>
  <text x="540" y="216" font-family="Arial, sans-serif" font-size="18" fill="#4f6049" text-anchor="middle">PROUDLY PRESENTED TO</text>
  <text x="540" y="290" font-family="Georgia, serif" font-size="48" font-weight="bold" fill="#1d4413" text-anchor="middle">${escapeXml(cert?.recipient_name || 'FoodLoop Volunteer')}</text>
  <line x1="250" y1="312" x2="830" y2="312" stroke="#cfe0be" stroke-width="2"/>
  <text x="540" y="362" font-family="Arial, sans-serif" font-size="20" fill="#2c3e26" text-anchor="middle">For successfully completing ${escapeXml(cert?.milestone_deliveries ?? 50)} verified surplus food deliveries</text>
  <text x="540" y="394" font-family="Arial, sans-serif" font-size="18" fill="#4f6049" text-anchor="middle">helping restaurants turn surplus food into hope for local partner NGOs.</text>
  <rect x="190" y="446" width="210" height="86" rx="12" fill="#f3f7ec" stroke="#d6e4c7"/>
  <text x="295" y="482" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#173611" text-anchor="middle">${escapeXml(cert?.milestone_deliveries ?? 50)}+</text>
  <text x="295" y="510" font-family="Arial, sans-serif" font-size="13" fill="#5b6855" text-anchor="middle">SUCCESSFUL DELIVERIES</text>
  <rect x="435" y="446" width="210" height="86" rx="12" fill="#f3f7ec" stroke="#d6e4c7"/>
  <text x="540" y="482" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#173611" text-anchor="middle">${escapeXml(cert?.effort_score_at_issue ?? 0)} pts</text>
  <text x="540" y="510" font-family="Arial, sans-serif" font-size="13" fill="#5b6855" text-anchor="middle">VOLUNTEER EFFORT SCORE</text>
  <rect x="680" y="446" width="210" height="86" rx="12" fill="#f3f7ec" stroke="#d6e4c7"/>
  <text x="785" y="482" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#173611" text-anchor="middle">${escapeXml(cert?.total_meals_delivered ?? 0)}</text>
  <text x="785" y="510" font-family="Arial, sans-serif" font-size="13" fill="#5b6855" text-anchor="middle">MEALS DELIVERED</text>
  <text x="120" y="618" font-family="Arial, sans-serif" font-size="14" fill="#5b6855">Certificate ID: ${escapeXml(cert?.certificate_code || 'FL-VERIFIED')}</text>
  <text x="960" y="618" font-family="Arial, sans-serif" font-size="14" fill="#5b6855" text-anchor="end">Issued on: ${escapeXml(issuedDate)}</text>
</svg>`;
}

export function VolunteerCertificateModal({ open, certificates = [], onClose }) {
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    if (open && certificates.length > 0) {
      setSelectedId(certificates[certificates.length - 1].id);
    }
  }, [certificates, open]);

  if (!open || certificates.length === 0) return null;

  const activeCert =
    certificates.find((item) => item.id === selectedId) ||
    certificates[certificates.length - 1];

  function handleDownloadSvg() {
    const svgText = buildCertificateSvg(activeCert);
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${activeCert.certificate_code || 'foodloop-certificate'}.svg`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f240b]/75 px-4 py-6 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="certificate-modal-title"
    >
      <div className="relative w-full max-w-2xl rounded-2xl border border-[#dfe9d4] bg-white p-5 sm:p-6 shadow-[0_24px_60px_-15px_rgba(9,24,6,0.5)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close certificate"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#5b6656] hover:bg-[#eff4e8]"
        >
          <X className="h-4 w-4" />
        </button>

        {certificates.length > 1 && (
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            {certificates.map((cert) => (
              <button
                key={cert.id}
                type="button"
                onClick={() => setSelectedId(cert.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                  cert.id === activeCert.id
                    ? 'border-[#173611] bg-[#173611] text-[#ccf44a]'
                    : 'border-[#d6e4c7] bg-white text-[#1b3214]'
                }`}
              >
                {cert.milestone_deliveries} Deliveries Milestone
              </button>
            ))}
          </div>
        )}

        <div className="rounded-2xl border-2 border-[#173611] bg-gradient-to-br from-[#fafcf7] via-white to-[#eef6df] p-6 sm:p-8 text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-[#173611] px-4 py-1 text-[11px] font-bold tracking-[0.14em] text-[#ccf44a] uppercase">
            <Award className="h-3.5 w-3.5" />
            <span>FoodLoop Impact Award</span>
          </div>

          <h2
            id="certificate-modal-title"
            className="mt-4 font-serif text-[26px] sm:text-[32px] font-medium text-[#14270f]"
          >
            Certificate of Food Rescue Excellence
          </h2>
          <p className="mt-1 text-[11.5px] font-semibold tracking-[0.12em] text-[#5c6c56] uppercase">
            Proudly Presented To
          </p>

          <p className="mt-3 font-serif text-[28px] sm:text-[34px] font-semibold text-[#1d4413]">
            {activeCert.recipient_name}
          </p>
          <div className="mx-auto mt-2 h-px w-56 bg-[#cfe0be]" />

          <p className="mt-4 mx-auto max-w-md text-[13px] leading-relaxed text-[#3d4d37]">
            For completing <strong>{activeCert.milestone_deliveries}</strong> verified
            surplus food deliveries and turning surplus food into hope for local
            partner NGOs.
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
            <div className="rounded-xl border border-[#d6e4c7] bg-white p-3">
              <p className="font-serif text-[22px] font-semibold text-[#173611]">
                {activeCert.milestone_deliveries}+
              </p>
              <p className="text-[10.5px] font-semibold text-[#5c6c56] uppercase">
                Deliveries Completed
              </p>
            </div>
            <div className="rounded-xl border border-[#d6e4c7] bg-white p-3">
              <p className="font-serif text-[22px] font-semibold text-[#173611]">
                {activeCert.effort_score_at_issue} pts
              </p>
              <p className="text-[10.5px] font-semibold text-[#5c6c56] uppercase">
                Effort Score
              </p>
            </div>
            <div className="rounded-xl border border-[#d6e4c7] bg-white p-3">
              <p className="font-serif text-[22px] font-semibold text-[#173611]">
                {activeCert.total_meals_delivered}
              </p>
              <p className="text-[10.5px] font-semibold text-[#5c6c56] uppercase">
                Meals Rescued
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#dfe9d4] pt-4 text-[11px] text-[#5c6c56]">
            <span>
              Certificate Code: <strong>{activeCert.certificate_code}</strong>
            </span>
            <span>
              Issued:{' '}
              <strong>
                {activeCert.issued_at
                  ? new Date(activeCert.issued_at).toLocaleDateString()
                  : 'Verified'}
              </strong>
            </span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#cfdcc1] bg-white px-4 py-2 text-[12px] font-semibold text-[#172b10] hover:bg-[#f7faf2]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#ccf44a] px-5 py-2 text-[12px] font-semibold text-[#11220b] hover:bg-[#d8fa68]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Certificate</span>
          </button>
        </div>
      </div>
    </div>
  );
}
