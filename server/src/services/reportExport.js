const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const { riskLevel } = require('../shared/constants');

// Stop spreadsheet formula injection from user-supplied text
const safe = (v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : v);

async function resultsWorkbook(res, exam, attempts) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Results');
  ws.columns = [
    ['Roll No', 'rollNo'], ['Name', 'name'], ['Status', 'status'], ['Objective', 'objective'],
    ['Manual', 'manual'], ['Total', 'total'], ['Max', 'max'], ['Violations', 'violations'],
    ['Risk Score', 'risk'], ['Risk Level', 'level'],
  ].map(([header, key]) => ({ header, key, width: 16 }));
  for (const a of attempts) {
    ws.addRow({
      rollNo: safe(a.studentId?.rollNo), name: safe(a.studentId?.name), status: a.status,
      objective: a.objectiveScore, manual: a.manualScore, total: a.totalScore, max: a.maxScore,
      violations: a.violationCount, risk: a.riskScore, level: a.riskOverride?.level || riskLevel(a.riskScore),
    });
  }
  ws.getRow(1).font = { bold: true };
  res.type('xlsx').attachment(`results-${exam._id}.xlsx`);
  await wb.xlsx.write(res);
  res.end();
}

function integrityPdf(res, { exam, attempt, student, violations, snapshots }) {
  const doc = new PDFDocument({ margin: 50 });
  res.type('pdf').attachment(`integrity-${attempt._id}.pdf`);
  doc.pipe(res);
  doc.fontSize(18).text('ExamGuard Integrity Report').moveDown();
  doc.fontSize(11)
    .text(`Exam: ${exam.title}`)
    .text(`Student: ${student.name} (${student.rollNo || 'no roll number'})`)
    .text(`Status: ${attempt.status} ${attempt.submitReason ? `(${attempt.submitReason})` : ''}`)
    .text(`Score: ${attempt.totalScore} / ${attempt.maxScore}${attempt.gradingComplete ? '' : ' (grading pending)'}`)
    .text(`Risk: ${attempt.riskScore} (${attempt.riskOverride?.level || riskLevel(attempt.riskScore)})`)
    .text(`Snapshots captured: ${snapshots.length}`)
    .moveDown();
  doc.fontSize(14).text('Violation Timeline').fontSize(10);
  if (!violations.length) doc.text('No violations recorded.');
  violations.forEach((v, i) => doc.text(`${i + 1}. ${v.occurredAt.toISOString()}  ${v.type}  (weight ${v.weight})`));
  doc.end();
}

module.exports = { resultsWorkbook, integrityPdf };
