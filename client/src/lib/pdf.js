// Prints the mark sheet to a multi-page PDF. The libraries load only when someone asks for a PDF.
export async function exportPdf(element, name = 'mark-sheet') {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const background = getComputedStyle(document.documentElement).getPropertyValue('--void').trim() || '#ffffff';
  const canvas = await html2canvas(element, { scale: 1.6, backgroundColor: background, useCORS: true, windowWidth: 980 });
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const ratio = width / canvas.width;
  const pageHeight = Math.floor(height / ratio);
  for (let offset = 0, page = 0; offset < canvas.height; offset += pageHeight, page += 1) {
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = Math.min(pageHeight, canvas.height - offset);
    slice.getContext('2d').drawImage(canvas, 0, offset, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
    if (page) pdf.addPage();
    pdf.setFillColor(background);
    pdf.rect(0, 0, width, height, 'F');
    pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, width, slice.height * ratio);
  }
  pdf.save(`${name}.pdf`);
}
