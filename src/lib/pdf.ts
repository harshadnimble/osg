import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import * as XLSX from 'xlsx';
import type { CertificateRow, InstituteSettings, PaymentRow } from '../types';

export function formatMoney(amount: number, symbol = '₹'): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export async function generateReceiptPDF(payment: PaymentRow, settings: InstituteSettings): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });

  // Navy header band
  doc.setFillColor(15, 37, 71);
  doc.rect(0, 0, 148, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(settings.instituteName, 12, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${settings.address}  ·  ${settings.phone}`, 12, 21);
  doc.text(`${settings.email}  ·  ${settings.website}`, 12, 26);

  // Title & receipt metadata
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('OFFICIAL FEE RECEIPT', 12, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Receipt No: ${payment.receiptNumber}`, 12, 51);
  doc.text(`Date: ${payment.paymentDate}`, 136, 51, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.line(12, 55, 136, 55);

  const sym = settings.currencySymbol === '₹' ? 'INR ' : settings.currencySymbol;
  autoTable(doc, {
    startY: 60,
    theme: 'plain',
    styles: { fontSize: 9.5, cellPadding: 3, textColor: [15, 23, 42] },
    columnStyles: { 0: { textColor: [100, 116, 139], cellWidth: 46 }, 1: { fontStyle: 'bold' } },
    body: [
      ['Student Name', payment.studentName],
      ['Student ID', payment.studentCode],
      ['Course', payment.courseName],
      ['Payment Method', payment.method.replace('_', ' ').toUpperCase()],
      ['Reference / UTR', payment.referenceNumber || 'Cash Receipt'],
      ['Amount Received', `${sym}${Number(payment.amountNum).toLocaleString('en-IN')}`],
      ['Verification Status', payment.status.toUpperCase()],
      ['Verified By', payment.verifiedByName || 'Institute Administration'],
    ],
  });

  // Footer box
  const y = 148;
  doc.setFillColor(242, 245, 250);
  doc.roundedRect(12, y, 124, 24, 2, 2, 'F');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('This is a verified computer-generated receipt issued by the institute.', 16, y + 8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 37, 71);
  doc.text(settings.directorName, 130, y + 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(settings.directorTitle, 130, y + 19.5, { align: 'right' });

  return doc.output('blob');
}

export async function generateCertificatePDF(cert: CertificateRow, settings: InstituteSettings): Promise<Blob> {
  // A4 Landscape executive certificate (297 x 210 mm)
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const w = 297;
  const h = 210;

  // Outer parchment-white border frame
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, w, h, 'F');

  doc.setDrawColor(15, 37, 71);
  doc.setLineWidth(3);
  doc.rect(9, 9, w - 18, h - 18);

  doc.setDrawColor(37, 99, 235);
  doc.setLineWidth(0.6);
  doc.rect(13, 13, w - 26, h - 26);

  // Subtle top navy accent bar
  doc.setFillColor(15, 37, 71);
  doc.rect(9, 9, w - 18, 8, 'F');

  // Corner geometric accents
  doc.setDrawColor(15, 37, 71);
  doc.setLineWidth(1);
  doc.line(18, 28, 38, 28);
  doc.line(w - 38, 28, w - 18, 28);

  // Institute Header
  doc.setTextColor(15, 37, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(settings.instituteName.toUpperCase(), w / 2, 34, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(settings.tagline, w / 2, 40, { align: 'center' });

  // Title
  doc.setFont('times', 'bold');
  doc.setFontSize(34);
  doc.setTextColor(15, 37, 71);
  doc.text('Certificate of Completion', w / 2, 62, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text('This is to certify that', w / 2, 76, { align: 'center' });

  // Recipient Name
  doc.setFont('times', 'bold');
  doc.setFontSize(30);
  doc.setTextColor(15, 23, 42);
  doc.text(cert.studentName, w / 2, 94, { align: 'center' });

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.5);
  doc.line(w / 2 - 70, 99, w / 2 + 70, 99);

  // Body
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11.5);
  doc.setTextColor(51, 65, 85);
  doc.text('has successfully completed the prescribed curriculum and assessments for', w / 2, 111, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(15, 37, 71);
  doc.text(cert.courseName, w / 2, 123, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Duration: ${cert.durationMonths} Month(s)   ·   Grade Awarded: ${cert.grade}   ·   Completed On: ${cert.completionDate}`,
    w / 2,
    134,
    { align: 'center' },
  );

  // Revoked watermark if applicable
  if (cert.status === 'revoked') {
    doc.setTextColor(220, 38, 38);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(48);
    doc.text('REVOKED', w / 2, h / 2 + 5, { align: 'center', angle: 20 });
  }

  // QR Verification Code
  const verifyUrl = `${window.location.origin}/?verify=${encodeURIComponent(cert.verificationCode)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 240,
    margin: 1,
    color: { dark: '#0F2547', light: '#FFFFFF' },
  });
  doc.addImage(qrDataUrl, 'PNG', 26, 149, 32, 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Scan to verify authenticity', 42, 185, { align: 'center' });
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 37, 71);
  doc.text(cert.verificationCode, 42, 189.5, { align: 'center' });

  // Center certificate meta
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Certificate No: ${cert.certificateNumber}`, w / 2, 174, { align: 'center' });
  doc.text(`Issue Date: ${cert.issueDate}`, w / 2, 179.5, { align: 'center' });
  doc.text(`Student ID: ${cert.studentCode}`, w / 2, 185, { align: 'center' });

  // Signature block
  doc.setDrawColor(15, 37, 71);
  doc.setLineWidth(0.5);
  doc.line(w - 86, 171, w - 26, 171);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 37, 71);
  doc.text(settings.directorName, w - 56, 177.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(settings.directorTitle, w - 56, 183, { align: 'center' });

  return doc.output('blob');
}

export function exportReportPDF(
  title: string,
  columns: string[],
  rows: (string | number)[][],
  settings: InstituteSettings,
) {
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 37, 71);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(settings.instituteName, 14, 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${title}  ·  Generated ${new Date().toISOString().slice(0, 10)}`, 14, 16.5);

  autoTable(doc, {
    startY: 28,
    head: [columns],
    body: rows.map((r) => r.map((v) => String(v))),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 37, 71], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [244, 246, 250] },
  });

  doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
}

export function exportReportExcel(
  title: string,
  columns: string[],
  rows: (string | number)[][],
) {
  const sheetData = [columns, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xlsx`);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function shareOrDownloadPDF(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], filename, { type: 'application/pdf' });
  if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ title, files: [file] });
      return 'shared';
    } catch {
      // User dismissed or unsupported fallback
    }
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}
