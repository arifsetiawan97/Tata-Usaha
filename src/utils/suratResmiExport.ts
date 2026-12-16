import type {
  Paragraph,
  Table,
  AlignmentType as DocxAlignmentType
} from 'docx';
import { AdminLetterFormatTemplate, OfficialLetterPaperSize, SchoolConfig } from '../types';
import { imageSourceToPngBytes } from './docxExport';
import {
  OfficialLetterData,
  PermohonanPesertaRow,
  shouldRecommendF4Paper,
  formatTanggalIndoFull,
  formatHariTanggalIndoFull,
  formatSuratIzinTanggalDisplay,
  formatRecipientDisplayLines,
  joinRecipientsPlain,
  resolveDisplayNomorSurat,
  interpolateLetterText
} from './suratResmiHelper';

export * from './suratResmiHelper';

type DocxModule = typeof import('docx');
let docxModuleCache: DocxModule | null = null;
async function loadDocx(): Promise<DocxModule> {
  if (!docxModuleCache) {
    docxModuleCache = await import('docx');
  }
  return docxModuleCache;
}

// Full A4 (210mm x 297mm = 11906 x 16838 twips) & Full F4 Folio (215mm x 330mm = 12190 x 18709 twips)
const A4_WIDTH_DXA = 11906;
const A4_HEIGHT_DXA = 16838;
const F4_WIDTH_DXA = 12190;
const F4_HEIGHT_DXA = 18709;
const MARGIN_TOP_DXA = 794; // ~1.4 cm
const MARGIN_BOTTOM_DXA = 794;
const MARGIN_LEFT_DXA = 964; // ~1.7 cm
const MARGIN_RIGHT_DXA = 964;
const CONTENT_WIDTH_DXA = A4_WIDTH_DXA - MARGIN_LEFT_DXA - MARGIN_RIGHT_DXA;
const LETTER_FONT = 'Arial';

function getPageGeometry(paperSize: OfficialLetterPaperSize = 'A4') {
  const pageWidth = paperSize === 'F4' ? F4_WIDTH_DXA : A4_WIDTH_DXA;
  const pageHeight = paperSize === 'F4' ? F4_HEIGHT_DXA : A4_HEIGHT_DXA;
  const contentWidth = pageWidth - MARGIN_LEFT_DXA - MARGIN_RIGHT_DXA;
  return { pageWidth, pageHeight, contentWidth };
}

function getLetterBordersNone(BorderStyle: DocxModule['BorderStyle']) {
  const NO_BORDER = {
    style: BorderStyle.NONE,
    size: 0,
    color: 'auto'
  };

  const BORDERS_NONE = {
    top: NO_BORDER,
    bottom: NO_BORDER,
    left: NO_BORDER,
    right: NO_BORDER,
    insideHorizontal: NO_BORDER,
    insideVertical: NO_BORDER
  };

  return { NO_BORDER, BORDERS_NONE };
}

async function createLetterKopTable(
  data: OfficialLetterData,
  schoolConfig: SchoolConfig,
  contentWidthDxa: number = CONTENT_WIDTH_DXA
): Promise<Table> {
  const {
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    WidthType,
    AlignmentType,
    BorderStyle,
    VerticalAlign,
    ImageRun
  } = await loadDocx();
  const { NO_BORDER } = getLetterBordersNone(BorderStyle);
  const leftSrc = data.kop.logoKiri || schoolConfig.logoKopKiri || schoolConfig.logoKabupatenUrl;
  const rightSrc = data.kop.logoKanan || schoolConfig.logoKopKanan || schoolConfig.logoSekolahUrl;

  const [leftPng, rightPng] = await Promise.all([
    imageSourceToPngBytes(leftSrc, 'left', { maxW: 160, maxH: 160 }),
    imageSourceToPngBytes(rightSrc, 'right', { maxW: 160, maxH: 160 })
  ]);

  const kopWidths = [1250, contentWidthDxa - 2500, 1250];
  const kopBottomBorder = { style: BorderStyle.DOUBLE, size: 18, color: '000000' };

  const centerParagraphs: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 230, after: 10 },
      children: [new TextRun({ text: data.kop.pemerintahDaerah.toUpperCase(), font: LETTER_FONT, size: 26 })] // 13pt
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 230, after: 10 },
      children: [new TextRun({ text: data.kop.dinasPendidikan.toUpperCase(), font: LETTER_FONT, size: 26 })] // 13pt
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { line: 240, after: 15 },
      children: [new TextRun({ text: data.kop.namaSekolah.toUpperCase(), font: LETTER_FONT, size: 32, bold: true })] // 16pt bold
    }),
    ...(data.kop.kecamatan.trim()
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { line: 230, after: 15 },
            children: [new TextRun({ text: data.kop.kecamatan.toUpperCase(), font: LETTER_FONT, size: 24 })] // 12pt
          })
        ]
      : []),
    ...(data.kop.alamatBaris.trim()
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { line: 210, after: 50 },
            children: [new TextRun({ text: data.kop.alamatBaris, font: LETTER_FONT, size: 17 })] // 8.5pt
          })
        ]
      : [])
  ];

  return new Table({
    width: { size: contentWidthDxa, type: WidthType.DXA },
    borders: {
      top: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
      bottom: kopBottomBorder
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: kopWidths[0], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: kopBottomBorder },
            margins: { top: 20, bottom: 90, left: 20, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: leftPng
                  ? [
                      new ImageRun({
                        data: leftPng.data,
                        transformation: { width: 66, height: 66 },
                        type: 'png'
                      })
                    ]
                  : [new TextRun({ text: '', font: LETTER_FONT, size: 18 })]
              })
            ]
          }),
          new TableCell({
            width: { size: kopWidths[1], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: kopBottomBorder },
            margins: { top: 20, bottom: 90, left: 40, right: 40 },
            children: centerParagraphs
          }),
          new TableCell({
            width: { size: kopWidths[2], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            borders: { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: kopBottomBorder },
            margins: { top: 20, bottom: 90, left: 40, right: 20 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: rightPng
                  ? [
                      new ImageRun({
                        data: rightPng.data,
                        transformation: { width: 66, height: 66 },
                        type: 'png'
                      })
                    ]
                  : [new TextRun({ text: '', font: LETTER_FONT, size: 18 })]
              })
            ]
          })
        ]
      })
    ]
  });
}

function createKeyValueRowsTable(
  entries: Array<{ label: string; value: string | string[] }>,
  labelWidthDxa: number = 2500
): Table {
  const { Table, WidthType, TableRow, TableCell, Paragraph, TextRun, BorderStyle } = docxModuleCache!;
  const { BORDERS_NONE } = getLetterBordersNone(BorderStyle);
  const colonWidthDxa = 260;
  const valWidthDxa = CONTENT_WIDTH_DXA - labelWidthDxa - colonWidthDxa;

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: entries.map(entry => {
      const valueLines = Array.isArray(entry.value)
        ? entry.value.length > 0
          ? entry.value
          : ['-']
        : [entry.value || '-'];

      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: labelWidthDxa, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 55, bottom: 55, left: 0, right: 40 },
            children: [
              new Paragraph({
                spacing: { line: 276, after: 0 },
                children: [new TextRun({ text: entry.label, font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: colonWidthDxa, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 55, bottom: 55, left: 0, right: 20 },
            children: [
              new Paragraph({
                spacing: { line: 276, after: 0 },
                children: [new TextRun({ text: ':', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: valWidthDxa, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 55, bottom: 55, left: 20, right: 0 },
            children: valueLines.map(
              (lineText, idx) =>
                new Paragraph({
                  spacing: { line: 276, after: idx < valueLines.length - 1 ? 40 : 0 },
                  children: [new TextRun({ text: lineText || '-', font: LETTER_FONT, size: 22 })]
                })
            )
          })
        ]
      });
    })
  });
}

function createSignatoryTable(data: OfficialLetterData): Table {
  const { Table, WidthType, TableRow, TableCell, Paragraph, TextRun, BorderStyle } = docxModuleCache!;
  const { BORDERS_NONE } = getLetterBordersNone(BorderStyle);
  const leftSpacerWidth = Math.round(CONTENT_WIDTH_DXA * 0.56); // ~56%
  const rightColWidth = CONTENT_WIDTH_DXA - leftSpacerWidth;
  const rightLabelWidth = 1550;
  const rightColonWidth = 220;
  const rightValueWidth = rightColWidth - rightLabelWidth - rightColonWidth;

  const innerMetaTable = new Table({
    width: { size: rightColWidth, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: rightLabelWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 20 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: 'Ditetapkan di', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: rightColonWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 10 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: ':', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: rightValueWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 10, right: 0 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: data.ditetapkanDi || '-', font: LETTER_FONT, size: 22 })]
              })
            ]
          })
        ]
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: rightLabelWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 20 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: 'Pada Tanggal', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: rightColonWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 10 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: ':', font: LETTER_FONT, size: 22 })]
              })
            ]
          }),
          new TableCell({
            width: { size: rightValueWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 10, right: 0 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: formatTanggalIndoFull(data.tanggalPenetapan),
                    font: LETTER_FONT,
                    size: 22
                  })
                ]
              })
            ]
          })
        ]
      })
    ]
  });

  const cleanNip = String(data.nipKepalaSekolah || '').trim();
  const formattedNip = cleanNip
    ? /^NIP/i.test(cleanNip)
      ? cleanNip
      : `NIP ${cleanNip}`
    : '';

  return new Table({
    width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: leftSpacerWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            children: [new Paragraph({ children: [] })]
          }),
          new TableCell({
            width: { size: rightColWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            children: [
              innerMetaTable,
              new Paragraph({
                spacing: { before: 320, after: 950 },
                children: [
                  new TextRun({
                    text: data.jabatanPenandaTangan || 'Kepala sekolah',
                    font: LETTER_FONT,
                    size: 22
                  })
                ]
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: data.namaKepalaSekolah || '-',
                    font: LETTER_FONT,
                    size: 22
                  })
                ]
              }),
              ...(formattedNip
                ? [
                    new Paragraph({
                      spacing: { after: 0 },
                      children: [
                        new TextRun({
                          text: formattedNip,
                          font: LETTER_FONT,
                          size: 22
                        })
                      ]
                    })
                  ]
                : [])
            ]
          })
        ]
      })
    ]
  });
}

function createCompactRightSignatoryTable(
  data: OfficialLetterData,
  contentWidthDxa: number,
  jabatanLabel: string
): Table {
  const { Table, WidthType, TableRow, TableCell, Paragraph, TextRun, BorderStyle } = docxModuleCache!;
  const { BORDERS_NONE } = getLetterBordersNone(BorderStyle);
  const leftSpacerWidth = Math.round(contentWidthDxa * 0.56);
  const rightColWidth = contentWidthDxa - leftSpacerWidth;
  const cleanNip = String(data.nipKepalaSekolah || '').trim();
  const formattedNip = cleanNip
    ? /^NIP/i.test(cleanNip)
      ? cleanNip
      : `NIP ${cleanNip}`
    : '';

  return new Table({
    width: { size: contentWidthDxa, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: leftSpacerWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            children: [new Paragraph({ children: [] })]
          }),
          new TableCell({
            width: { size: rightColWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            children: [
              new Paragraph({
                spacing: { before: 120, after: 850 },
                children: [
                  new TextRun({
                    text: jabatanLabel,
                    font: LETTER_FONT,
                    size: 21
                  })
                ]
              }),
              new Paragraph({
                spacing: { after: 30 },
                children: [
                  new TextRun({
                    text: data.namaKepalaSekolah || '-',
                    font: LETTER_FONT,
                    size: 21
                  })
                ]
              }),
              ...(formattedNip
                ? [
                    new Paragraph({
                      spacing: { after: 0 },
                      children: [
                        new TextRun({
                          text: formattedNip,
                          font: LETTER_FONT,
                          size: 21
                        })
                      ]
                    })
                  ]
                : [])
            ]
          })
        ]
      })
    ]
  });
}

function createRightAddressBlockTable(
  penerimaText: string,
  alamatTujuan: string,
  contentWidthDxa: number
): Table {
  const { Paragraph, TextRun, Table, WidthType, TableRow, TableCell, BorderStyle } = docxModuleCache!;
  const { BORDERS_NONE } = getLetterBordersNone(BorderStyle);
  const leftWidth = Math.round(contentWidthDxa * 0.5);
  const rightWidth = contentWidthDxa - leftWidth;
  const lines = String(penerimaText || '-')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  const addrParagraphs: Paragraph[] = [
    new Paragraph({
      spacing: { line: 240, after: 20 },
      children: [
        new TextRun({
          text: `Yth. Kepada ${lines[0] || '-'}`,
          font: LETTER_FONT,
          size: 21
        })
      ]
    }),
    ...lines.slice(1).map(
      line =>
        new Paragraph({
          indent: { left: 420 },
          spacing: { line: 240, after: 20 },
          children: [new TextRun({ text: line, font: LETTER_FONT, size: 21 })]
        })
    ),
    new Paragraph({
      spacing: { line: 240, after: 20 },
      children: [new TextRun({ text: 'di –', font: LETTER_FONT, size: 21 })]
    }),
    new Paragraph({
      indent: { left: 420 },
      spacing: { line: 240, after: 0 },
      children: [new TextRun({ text: alamatTujuan || 'Tempat', font: LETTER_FONT, size: 21 })]
    })
  ];

  return new Table({
    width: { size: contentWidthDxa, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: leftWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            children: [new Paragraph({ children: [] })]
          }),
          new TableCell({
            width: { size: rightWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            children: addrParagraphs
          })
        ]
      })
    ]
  });
}

function createPermohonanMetaAndAddressTable(
  data: OfficialLetterData,
  displayNomor: string,
  contentWidthDxa: number
): Table {
  const { Paragraph, TextRun, Table, WidthType, TableRow, TableCell, BorderStyle } = docxModuleCache!;
  const { BORDERS_NONE } = getLetterBordersNone(BorderStyle);
  const leftWidth = Math.round(contentWidthDxa * 0.54);
  const rightWidth = contentWidthDxa - leftWidth;
  const lines = String(data.penerimaSurat || '-')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  const innerLeft = createKeyValueRowsTable(
    [
      { label: 'Nomor', value: displayNomor },
      { label: 'Lampiran', value: data.lampiran || '-' },
      { label: 'Hal', value: data.judulTugas || data.jenisSurat }
    ],
    1150
  );

  const rightParagraphs: Paragraph[] = [
    new Paragraph({
      spacing: { line: 250, after: 20 },
      children: [
        new TextRun({
          text: `Yth. Kepada ${lines[0] || '-'}`,
          font: LETTER_FONT,
          size: 21
        })
      ]
    }),
    ...lines.slice(1).map(
      line =>
        new Paragraph({
          indent: { left: 420 },
          spacing: { line: 250, after: 20 },
          children: [new TextRun({ text: line, font: LETTER_FONT, size: 21 })]
        })
    ),
    new Paragraph({
      spacing: { line: 250, after: 20 },
      children: [new TextRun({ text: 'di –', font: LETTER_FONT, size: 21 })]
    }),
    new Paragraph({
      indent: { left: 420 },
      spacing: { line: 250, after: 0 },
      children: [
        new TextRun({
          text: data.alamatTujuan || data.tempatTugas || 'Tempat',
          font: LETTER_FONT,
          size: 21
        })
      ]
    })
  ];

  return new Table({
    width: { size: contentWidthDxa, type: WidthType.DXA },
    borders: BORDERS_NONE,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: leftWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 0, right: 120 },
            children: [innerLeft]
          }),
          new TableCell({
            width: { size: rightWidth, type: WidthType.DXA },
            borders: BORDERS_NONE,
            margins: { top: 20, bottom: 20, left: 120, right: 0 },
            children: rightParagraphs
          })
        ]
      })
    ]
  });
}

function createPermohonanPesertaTable(rows: PermohonanPesertaRow[]): Table {
  const { BorderStyle, TableCell, WidthType, VerticalAlign, Paragraph, TextRun, Table, TableRow, AlignmentType } = docxModuleCache!;
  const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
  const tableBorders = {
    top: cellBorder,
    bottom: cellBorder,
    left: cellBorder,
    right: cellBorder,
    insideHorizontal: cellBorder,
    insideVertical: cellBorder
  };
  const colWidths = [2100, 1700, 1700, 2100]; // centered 7600 DXA

  const makeCell = (text: string, width: number, bold = false, align: (typeof DocxAlignmentType)[keyof typeof DocxAlignmentType] = AlignmentType.CENTER) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: tableBorders,
      margins: { top: 60, bottom: 60, left: 90, right: 90 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          alignment: align,
          spacing: { after: 0 },
          children: [new TextRun({ text, font: LETTER_FONT, size: 21, bold })]
        })
      ]
    });

  const totalL = rows.reduce((acc, r) => acc + (Number(r.lakiLaki) || 0), 0);
  const totalP = rows.reduce((acc, r) => acc + (Number(r.perempuan) || 0), 0);

  return new Table({
    width: { size: 7600, type: WidthType.DXA },
    alignment: AlignmentType.CENTER,
    borders: tableBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          makeCell('Nama', colWidths[0], true, AlignmentType.CENTER),
          makeCell('Laki - Laki', colWidths[1], true, AlignmentType.CENTER),
          makeCell('Perempuan', colWidths[2], true, AlignmentType.CENTER),
          makeCell('Jumlah (L + P)', colWidths[3], true, AlignmentType.CENTER)
        ]
      }),
      ...rows.map(r => {
        const lVal = Number(r.lakiLaki) || 0;
        const pVal = Number(r.perempuan) || 0;
        return new TableRow({
          cantSplit: true,
          children: [
            makeCell(r.nama || '-', colWidths[0], false, AlignmentType.LEFT),
            makeCell(String(lVal), colWidths[1], false, AlignmentType.CENTER),
            makeCell(String(pVal), colWidths[2], false, AlignmentType.CENTER),
            makeCell(String(lVal + pVal), colWidths[3], false, AlignmentType.CENTER)
          ]
        });
      }),
      new TableRow({
        cantSplit: true,
        children: [
          makeCell('Jumlah', colWidths[0], false, AlignmentType.LEFT),
          makeCell(String(totalL), colWidths[1], false, AlignmentType.CENTER),
          makeCell(String(totalP), colWidths[2], false, AlignmentType.CENTER),
          makeCell(String(totalL + totalP), colWidths[3], false, AlignmentType.CENTER)
        ]
      })
    ]
  });
}

function createSuratPengantarBorderedTable(
  data: OfficialLetterData,
  contentWidthDxa: number,
  closingText: string
): Table {
  const { BorderStyle, TableCell, WidthType, VerticalAlign, Paragraph, AlignmentType, TextRun, Table, TableRow } = docxModuleCache!;
  const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
  const tableBorders = {
    top: cellBorder,
    bottom: cellBorder,
    left: cellBorder,
    right: cellBorder,
    insideHorizontal: cellBorder,
    insideVertical: cellBorder
  };
  const colWidths = [
    580,
    Math.round(contentWidthDxa * 0.49),
    Math.round(contentWidthDxa * 0.14),
    contentWidthDxa - 580 - Math.round(contentWidthDxa * 0.49) - Math.round(contentWidthDxa * 0.14)
  ];

  const makeHeaderCell = (text: string, width: number) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      borders: tableBorders,
      margins: { top: 70, bottom: 70, left: 70, right: 70 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 0 },
          children: [new TextRun({ text, font: LETTER_FONT, size: 20, bold: true })]
        })
      ]
    });

  const peopleList = (data.pengantarPeople || []).filter(p => p.nama.trim());
  const col2Paragraphs: Paragraph[] = [
    new Paragraph({
      spacing: { line: 230, after: peopleList.length > 0 ? 110 : 0 },
      children: [
        new TextRun({
          text: peopleList.length > 0 ? `${data.judulTugas || 'Daftar Dokumen / Berkas'}:` : data.judulTugas || '-',
          font: LETTER_FONT,
          size: 20
        })
      ]
    })
  ];

  peopleList.forEach((person, idx) => {
    col2Paragraphs.push(
      new Paragraph({
        indent: { left: 260 },
        spacing: { line: 220, after: 0 },
        children: [
          new TextRun({ text: `${idx + 1}.  Nama          : `, font: LETTER_FONT, size: 19 }),
          new TextRun({ text: person.nama.trim(), font: LETTER_FONT, size: 19, bold: true })
        ]
      })
    );
    if (person.nip?.trim()) {
      col2Paragraphs.push(
        new Paragraph({
          indent: { left: 560 },
          spacing: { line: 220, after: 0 },
          children: [
            new TextRun({ text: `NIP.             : ${person.nip.trim()}`, font: LETTER_FONT, size: 19 })
          ]
        })
      );
    }
    if (person.unitKerja?.trim()) {
      col2Paragraphs.push(
        new Paragraph({
          indent: { left: 560 },
          spacing: { line: 220, after: idx < peopleList.length - 1 ? 65 : 0 },
          children: [
            new TextRun({
              text: `Unit Kerja    : ${person.unitKerja.trim()}`,
              font: LETTER_FONT,
              size: 19
            })
          ]
        })
      );
    }
  });

  const col4Paragraphs: Paragraph[] = [
    new Paragraph({
      spacing: { line: 230, after: peopleList.length > 0 ? 120 : 0 },
      children: [
        new TextRun({
          text: data.keterangan?.trim() || closingText || '-',
          font: LETTER_FONT,
          size: 19
        })
      ]
    }),
    ...peopleList.map(
      (person, idx) =>
        new Paragraph({
          spacing: { line: 240, after: idx < peopleList.length - 1 ? 80 : 0 },
          children: [
            new TextRun({ text: `${idx + 1}. `, font: LETTER_FONT, size: 19, bold: true }),
            new TextRun({ text: person.nama.trim(), font: LETTER_FONT, size: 19 })
          ]
        })
    )
  ];

  return new Table({
    width: { size: contentWidthDxa, type: WidthType.DXA },
    borders: tableBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          makeHeaderCell('NO.', colWidths[0]),
          makeHeaderCell('JENIS YANG DIKIRIM', colWidths[1]),
          makeHeaderCell('BANYAKNYA', colWidths[2]),
          makeHeaderCell('KETERANGAN', colWidths[3])
        ]
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: colWidths[0], type: WidthType.DXA },
            borders: tableBorders,
            margins: { top: 80, bottom: 80, left: 70, right: 70 },
            verticalAlign: VerticalAlign.TOP,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 0 },
                children: [new TextRun({ text: '1', font: LETTER_FONT, size: 20 })]
              })
            ]
          }),
          new TableCell({
            width: { size: colWidths[1], type: WidthType.DXA },
            borders: tableBorders,
            margins: { top: 80, bottom: 80, left: 90, right: 90 },
            verticalAlign: VerticalAlign.TOP,
            children: col2Paragraphs
          }),
          new TableCell({
            width: { size: colWidths[2], type: WidthType.DXA },
            borders: tableBorders,
            margins: { top: 80, bottom: 80, left: 70, right: 70 },
            verticalAlign: VerticalAlign.TOP,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: data.banyaknya || '1 (satu) berkas',
                    font: LETTER_FONT,
                    size: 20
                  })
                ]
              })
            ]
          }),
          new TableCell({
            width: { size: colWidths[3], type: WidthType.DXA },
            borders: tableBorders,
            margins: { top: 80, bottom: 80, left: 90, right: 90 },
            verticalAlign: VerticalAlign.TOP,
            children: col4Paragraphs
          })
        ]
      })
    ]
  });
}

export async function downloadOfficialLetterDocx(
  data: OfficialLetterData,
  schoolConfig: SchoolConfig,
  formatTemplate?: AdminLetterFormatTemplate
): Promise<void> {
  const { Document, Packer, Paragraph, TextRun, AlignmentType } = await loadDocx();
  const effectivePaper: OfficialLetterPaperSize =
    data.paperSize ||
    (shouldRecommendF4Paper(data) ? 'F4' : formatTemplate?.defaultPaperSize || 'A4');
  const { pageWidth, pageHeight, contentWidth } = getPageGeometry(effectivePaper);

  const kopTable = await createLetterKopTable(data, schoolConfig, contentWidth);
  const displayNomor = resolveDisplayNomorSurat(data);
  const schoolNameUpper = (data.kop.namaSekolah || schoolConfig.namaSekolah || 'SEKOLAH').toUpperCase();

  const resolvedLayout =
    formatTemplate?.layoutMode ||
    (data.jenisSurat === 'Surat Tugas' || data.jenisSurat === 'Surat Izin'
      ? 'tugas_izin'
      : data.jenisSurat === 'Surat Pengantar'
      ? 'pengantar_tabel'
      : 'naskah_resmi');

  const isPermohonanVariant =
    formatTemplate?.id === 'surat_permohonan' ||
    data.templateFormatId === 'surat_permohonan' ||
    /permohonan/i.test(String(data.jenisSurat));

  const headingTitle =
    formatTemplate?.heading?.trim() ||
    (data.jenisSurat === 'Surat Tugas'
      ? 'SURAT TUGAS'
      : data.jenisSurat === 'Surat Izin'
      ? 'SURAT IZIN'
      : data.jenisSurat === 'Surat Pengantar'
      ? 'SURAT PENGANTAR'
      : data.jenisSurat === 'Surat Permohonan'
      ? 'SURAT PERMOHONAN'
      : data.jenisSurat === 'Surat Sakit'
      ? 'SURAT KETERANGAN SAKIT'
      : String(data.jenisSurat || 'SURAT RESMI').toUpperCase());

  const bodyChildren: Array<Paragraph | Table> = [kopTable];
  const recipientLines = formatRecipientDisplayLines(data.penerimaList, data.penerimaSurat);

  if (resolvedLayout === 'pengantar_tabel') {
    const closing = interpolateLetterText(
      formatTemplate?.closingParagraph ||
        'Bersama ini kami sampaikan untuk dapat diproses sebagaimana mestinya, dan terima kasih',
      data,
      schoolConfig.namaSekolah || 'Sekolah'
    );

    const kepsekUpperTitle = interpolateLetterText(
      formatTemplate?.jabatanPenandaTangan || `KEPALA ${schoolNameUpper}`,
      data,
      schoolNameUpper
    ).toUpperCase();

    bodyChildren.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 120, after: 140 },
        children: [
          new TextRun({
            text: `${data.ditetapkanDi || 'Teluk'}, ${formatTanggalIndoFull(data.tanggalPenetapan)}`,
            font: LETTER_FONT,
            size: 21
          })
        ]
      }),
      createRightAddressBlockTable(
        data.penerimaSurat || '-',
        data.alamatTujuan || data.tempatTugas || 'Muara Bulian',
        contentWidth
      ),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 240, after: 30 },
        children: [
          new TextRun({
            text: headingTitle,
            font: LETTER_FONT,
            size: 24,
            bold: true,
            underline: {}
          })
        ]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: `Nomor : ${displayNomor}`,
            font: LETTER_FONT,
            size: 21
          })
        ]
      }),
      createSuratPengantarBorderedTable(data, contentWidth, closing),
      new Paragraph({ spacing: { before: 220 }, children: [] }),
      createCompactRightSignatoryTable(data, contentWidth, kepsekUpperTitle)
    );
  } else if (resolvedLayout === 'naskah_resmi' && isPermohonanVariant) {
    const intro = interpolateLetterText(
      formatTemplate?.introParagraph ||
        `Dalam rangka menunjang kegiatan pembelajaran dan layanan di ${data.kop.namaSekolah || schoolConfig.namaSekolah || 'Sekolah'}, bersama ini kami mengajukan permohonan sebagai berikut:`,
      data,
      schoolConfig.namaSekolah || 'Sekolah'
    );
    const closing = interpolateLetterText(
      formatTemplate?.closingParagraph ||
        'Demikian surat permohonan ini kami sampaikan. Atas perhatian, dukungan, dan izin yang diberikan, kami ucapkan terima kasih.',
      data,
      schoolConfig.namaSekolah || 'Sekolah'
    );

    bodyChildren.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 100, after: 120 },
        children: [
          new TextRun({
            text: `${data.ditetapkanDi || 'Teluk'}, ${formatTanggalIndoFull(data.tanggalPenetapan)}`,
            font: LETTER_FONT,
            size: 21
          })
        ]
      }),
      createPermohonanMetaAndAddressTable(data, displayNomor, contentWidth),
      new Paragraph({
        spacing: { before: 200, after: 160 },
        children: [new TextRun({ text: 'Dengan Hormat,', font: LETTER_FONT, size: 22 })]
      }),
      new Paragraph({
        spacing: { after: 180, line: 276 },
        children: [new TextRun({ text: intro, font: LETTER_FONT, size: 22 })]
      })
    );

    const hasPesertaTable = Boolean(data.permohonanPesertaRows && data.permohonanPesertaRows.length > 0);
    const activityEntries: Array<{ label: string; value: string }> = [
      { label: 'Hari / Tanggal', value: formatHariTanggalIndoFull(data.tanggalMulai) },
      ...(data.waktu ? [{ label: 'Waktu', value: data.waktu }] : []),
      ...(data.permohonanTujuanKegiatan?.trim()
        ? [{ label: 'Tujuan Kegiatan', value: data.permohonanTujuanKegiatan.trim() }]
        : []),
      ...(hasPesertaTable ? [{ label: 'Jumlah Peserta', value: '' }] : [])
    ];

    bodyChildren.push(createKeyValueRowsTable(activityEntries, 2300));

    if (hasPesertaTable && data.permohonanPesertaRows) {
      bodyChildren.push(
        new Paragraph({ spacing: { before: 120 }, children: [] }),
        createPermohonanPesertaTable(data.permohonanPesertaRows)
      );
    }

    if (data.permohonanModaTransportasi?.trim()) {
      bodyChildren.push(
        new Paragraph({
          spacing: { before: 180, after: 120 },
          children: [
            new TextRun({
              text: `Moda Transportasi  : ${data.permohonanModaTransportasi.trim()}`,
              font: LETTER_FONT,
              size: 22
            })
          ]
        })
      );
    }

    if (data.permohonanPenutupTambahan?.trim() || data.keterangan?.trim()) {
      bodyChildren.push(
        new Paragraph({
          spacing: { before: 120, after: 140, line: 276 },
          children: [
            new TextRun({
              text: (data.permohonanPenutupTambahan || data.keterangan || '').trim(),
              font: LETTER_FONT,
              size: 22
            })
          ]
        })
      );
    }

    bodyChildren.push(
      new Paragraph({
        spacing: { before: 60, after: 220, line: 276 },
        children: [new TextRun({ text: closing, font: LETTER_FONT, size: 22 })]
      }),
      createCompactRightSignatoryTable(
        data,
        contentWidth,
        data.jabatanPenandaTangan || formatTemplate?.jabatanPenandaTangan || 'Kepala Sekolah'
      )
    );
  } else {
    bodyChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 240, after: 40 },
        children: [
          new TextRun({
            text: headingTitle,
            font: LETTER_FONT,
            size: 24,
            bold: true,
            underline: {}
          })
        ]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 380 },
        children: [
          new TextRun({
            text: `Nomor : ${displayNomor}`,
            font: LETTER_FONT,
            size: 22
          })
        ]
      })
    );

    if (resolvedLayout === 'tugas_izin' && data.jenisSurat === 'Surat Tugas') {
      const sub1 = interpolateLetterText(
        formatTemplate?.subHeadingLine1 || `KEPALA ${schoolNameUpper}`,
        data,
        schoolNameUpper
      ).toUpperCase();
      const sub2 = formatTemplate?.subHeadingLine2 || 'MENUGASKAN:';

      bodyChildren.push(
        createKeyValueRowsTable([{ label: 'Dasar', value: data.dasar || '-' }], 1150),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 420, after: 100 },
          children: [new TextRun({ text: sub1, font: LETTER_FONT, size: 22, bold: true })]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 360 },
          children: [new TextRun({ text: sub2, font: LETTER_FONT, size: 22, bold: true })]
        }),
        createKeyValueRowsTable(
          [
            { label: 'Kepada', value: recipientLines.length > 0 ? recipientLines : ['-'] },
            { label: 'Untuk', value: data.judulTugas || '-' },
            { label: 'Tempat Tujuan', value: data.tempatTugas || '-' },
            { label: 'Pada Hari / Tanggal', value: formatHariTanggalIndoFull(data.tanggalMulai) },
            { label: 'Waktu', value: data.waktu || '08.00 WIB s/d selesai' }
          ],
          2550
        )
      );
    } else if (resolvedLayout === 'tugas_izin') {
      const sub1 = interpolateLetterText(
        formatTemplate?.subHeadingLine1 || `KEPALA ${schoolNameUpper}`,
        data,
        schoolNameUpper
      ).toUpperCase();
      const sub2 = formatTemplate?.subHeadingLine2 || 'MEMBERI IZIN:';

      bodyChildren.push(
        createKeyValueRowsTable([{ label: 'Dasar', value: data.dasar || '-' }], 1150),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 420, after: 100 },
          children: [new TextRun({ text: sub1, font: LETTER_FONT, size: 22, bold: true })]
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 360 },
          children: [new TextRun({ text: sub2, font: LETTER_FONT, size: 22, bold: true })]
        }),
        createKeyValueRowsTable(
          [
            { label: 'Kepada', value: recipientLines.length > 0 ? recipientLines : ['-'] },
            { label: 'Untuk', value: data.keterangan || data.judulTugas || 'Tidak hadir' },
            {
              label: 'Pada Tanggal',
              value: formatSuratIzinTanggalDisplay(data.tanggalMulai, data.tanggalSelesai)
            },
            { label: 'Waktu', value: data.waktu || '-' }
          ],
          2550
        )
      );
    } else {
      const intro = interpolateLetterText(
        formatTemplate?.introParagraph ||
          `Yang bertanda tangan di bawah ini Kepala ${data.kop.namaSekolah || schoolConfig.namaSekolah || 'Sekolah'} menerangkan bahwa:`,
        data,
        schoolConfig.namaSekolah || 'Sekolah'
      );
      const closing = interpolateLetterText(
        formatTemplate?.closingParagraph ||
          'Demikian surat resmi ini dibuat untuk dapat dipergunakan sebagaimana mestinya.',
        data,
        schoolConfig.namaSekolah || 'Sekolah'
      );
      const ketLabel = formatTemplate?.keteranganLabel || 'Keterangan';

      bodyChildren.push(
        new Paragraph({
          spacing: { before: 60, after: 180, line: 276 },
          children: [new TextRun({ text: intro, font: LETTER_FONT, size: 22 })]
        }),
        createKeyValueRowsTable(
          [
            { label: 'Nama / Tujuan Surat', value: data.penerimaSurat || '-' },
            ...(data.judulTugas ? [{ label: 'Perihal / Judul', value: data.judulTugas }] : []),
            { label: 'Pembuat / Pengusul Surat', value: data.pembuatSurat || '-' },
            { label: 'Pada Hari / Tanggal', value: formatHariTanggalIndoFull(data.tanggalMulai) },
            { label: ketLabel, value: data.keterangan || '-' }
          ],
          2700
        ),
        new Paragraph({
          spacing: { before: 240, after: 160, line: 276 },
          children: [new TextRun({ text: closing, font: LETTER_FONT, size: 22 })]
        })
      );
    }

    bodyChildren.push(
      new Paragraph({ spacing: { before: 420 }, children: [] }),
      createSignatoryTable(data)
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: pageWidth,
              height: pageHeight
            },
            margin: {
              top: MARGIN_TOP_DXA,
              right: MARGIN_RIGHT_DXA,
              bottom: MARGIN_BOTTOM_DXA,
              left: MARGIN_LEFT_DXA
            }
          }
        },
        children: bodyChildren
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  const plainRecipients = joinRecipientsPlain(data.penerimaList, data.penerimaSurat);
  const safeRecipient = (plainRecipients || 'Dokumen').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);
  const filename = `${String(data.jenisSurat).replace(/\s+/g, '_')}_${safeRecipient}_${effectivePaper}_${data.tanggalMulai || 'Resmi'}.docx`;
  triggerBlobDownload(blob, filename);
}

/**
 * Generates a starter custom .docx template pre-filled with {{tag}} placeholders
 * matching the official A4 PDF layout so users can edit it in Word and re-upload.
 */
export async function downloadStarterTemplateDocx(schoolConfig: SchoolConfig): Promise<void> {
  const { Document, Packer, Paragraph, TextRun, AlignmentType } = await loadDocx();
  const starterData: OfficialLetterData = {
    jenisSurat: 'Surat Tugas',
    nomorSurat: '{{nomor_surat}}',
    dasar: '{{dasar}}',
    judulTugas: '{{judul_tugas}}',
    penerimaSurat: '{{penerima}}',
    tempatTugas: '{{tempat_tugas}}',
    tanggalMulai: '',
    waktu: '{{waktu}}',
    keterangan: '{{keterangan}}',
    pembuatSurat: '{{pembuat_surat}}',
    ditetapkanDi: '{{ditetapkan_di}}',
    tanggalPenetapan: '',
    jabatanPenandaTangan: 'Kepala sekolah',
    namaKepalaSekolah: '{{kepala_sekolah}}',
    nipKepalaSekolah: '{{nip_kepsek}}',
    kop: {
      pemerintahDaerah: schoolConfig.pemerintahDaerah || 'PEMERINTAHAN KABUPATEN BATANG HARI',
      dinasPendidikan: schoolConfig.dinasPendidikan || 'DINAS PENDIDIKAN DAN KEBUDAYAAN',
      namaSekolah: schoolConfig.namaSekolah || 'SMP NEGERI SATU ATAP TELUK',
      kecamatan: 'KECAMATAN PEMAYUNG',
      alamatBaris: 'RT.15 Desa Teluk, Kec. Pemayung, Kab. Batang Hari, NSS: 20.1.10.01.06.008, NPSN: 10.506.082, Pos:36657'
    }
  };

  const kopTable = await createLetterKopTable(starterData, schoolConfig);
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: A4_WIDTH_DXA, height: A4_HEIGHT_DXA },
            margin: {
              top: MARGIN_TOP_DXA,
              right: MARGIN_RIGHT_DXA,
              bottom: MARGIN_BOTTOM_DXA,
              left: MARGIN_LEFT_DXA
            }
          }
        },
        children: [
          kopTable,
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 240, after: 40 },
            children: [new TextRun({ text: '{{judul_surat}}', font: LETTER_FONT, size: 24, bold: true, underline: {} })]
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 420 },
            children: [new TextRun({ text: 'Nomor : {{nomor_surat}}', font: LETTER_FONT, size: 22 })]
          }),
          createKeyValueRowsTable([{ label: 'Dasar', value: '{{dasar}}' }], 1150),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 420, after: 100 },
            children: [
              new TextRun({
                text: `KEPALA ${(schoolConfig.namaSekolah || 'SMP NEGERI SATU ATAP TELUK').toUpperCase()}`,
                font: LETTER_FONT,
                size: 22,
                bold: true
              })
            ]
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 360 },
            children: [new TextRun({ text: 'MENUGASKAN:', font: LETTER_FONT, size: 22, bold: true })]
          }),
          createKeyValueRowsTable(
            [
              { label: 'Kepada', value: '{{penerima}}' },
              { label: 'Untuk', value: '{{judul_tugas}}' },
              { label: 'Tempat Tujuan', value: '{{tempat_tugas}}' },
              { label: 'Pada Hari / Tanggal', value: '{{hari_tanggal}}' },
              { label: 'Waktu', value: '{{waktu}}' }
            ],
            2550
          ),
          new Paragraph({ spacing: { before: 420 }, children: [] }),
          createSignatoryTable({
            ...starterData,
            tanggalPenetapan: '{{tanggal_tetap}}'
          })
        ]
      }
    ]
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, 'Template_Surat_A4_Dengan_Tag.docx');
}

function replacePlaceholdersInXmlString(
  xmlStr: string,
  replacements: Record<string, string>
): string {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
  if (xmlDoc.getElementsByTagName('parsererror').length > 0) {
    return xmlStr;
  }

  const paragraphs = Array.from(xmlDoc.getElementsByTagName('w:p'));
  for (const p of paragraphs) {
    const tNodes = Array.from(p.getElementsByTagName('w:t'));
    if (tNodes.length === 0) continue;

    let combined = tNodes.map(n => n.textContent || '').join('');
    if (!combined.includes('{{')) continue;

    // Iteratively replace {{key}} even when split across multiple <w:t> elements
    const tagRegex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
    let match: RegExpExecArray | null;
    const matches: Array<{ start: number; end: number; replacement: string }> = [];
    while ((match = tagRegex.exec(combined)) !== null) {
      const key = match[1].toLowerCase();
      if (Object.prototype.hasOwnProperty.call(replacements, key)) {
        matches.push({
          start: match.index,
          end: match.index + match[0].length,
          replacement: replacements[key]
        });
      }
    }

    if (matches.length === 0) continue;

    // Apply from end to start so earlier indices remain valid
    for (let i = matches.length - 1; i >= 0; i--) {
      const m = matches[i];
      let cursor = 0;
      let inserted = false;

      for (const tNode of tNodes) {
        const text = tNode.textContent || '';
        const nodeStart = cursor;
        const nodeEnd = cursor + text.length;
        cursor = nodeEnd;

        if (nodeEnd <= m.start || nodeStart >= m.end) {
          continue;
        }

        const localStart = Math.max(0, m.start - nodeStart);
        const localEnd = Math.min(text.length, m.end - nodeStart);
        const before = text.slice(0, localStart);
        const after = text.slice(localEnd);

        if (!inserted) {
          tNode.textContent = `${before}${m.replacement}${after}`;
          tNode.setAttribute('xml:space', 'preserve');
          inserted = true;
        } else {
          tNode.textContent = `${before}${after}`;
        }
      }

      combined = tNodes.map(n => n.textContent || '').join('');
    }
  }

  return new XMLSerializer().serializeToString(xmlDoc);
}

/**
 * Fills a user-uploaded .docx template (stored as base64 DataURL) with current letter data
 * while keeping 100% of the uploaded Word file's exact styling, tables, and logos.
 */
export async function fillUploadedDocxAndDownload(
  templateSource: string,
  data: OfficialLetterData,
  formatTemplate?: AdminLetterFormatTemplate
): Promise<void> {
  const trimmedSource = String(templateSource || '').trim();
  let zipInput: ArrayBuffer | Uint8Array;
  if (/^https?:\/\//i.test(trimmedSource)) {
    const resp = await fetch(trimmedSource);
    if (!resp.ok) {
      throw new Error(`Gagal mengunduh template Word (.docx) dari server (${resp.status}).`);
    }
    zipInput = await resp.arrayBuffer();
  } else {
    const base64Part = trimmedSource.includes(',')
      ? trimmedSource.split(',')[1]
      : trimmedSource;
    const binaryStr = atob(base64Part);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    zipInput = bytes;
  }

  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(zipInput);
  const displayNomor = resolveDisplayNomorSurat(data);
  const hariTanggal =
    data.jenisSurat === 'Surat Izin'
      ? formatSuratIzinTanggalDisplay(data.tanggalMulai, data.tanggalSelesai)
      : formatHariTanggalIndoFull(data.tanggalMulai);
  const tanggalTetap = formatTanggalIndoFull(data.tanggalPenetapan);
  const recipientLines = formatRecipientDisplayLines(data.penerimaList, data.penerimaSurat);
  const formattedRecipients = recipientLines.length > 0 ? recipientLines.join('; ') : '-';
  const plainRecipients = joinRecipientsPlain(data.penerimaList, data.penerimaSurat);
  const judulSurat =
    formatTemplate?.heading?.trim() ||
    (data.jenisSurat === 'Surat Tugas'
      ? 'SURAT TUGAS'
      : data.jenisSurat === 'Surat Izin'
      ? 'SURAT IZIN'
      : data.jenisSurat === 'Surat Pengantar'
      ? 'SURAT PENGANTAR'
      : data.jenisSurat === 'Surat Permohonan'
      ? 'SURAT PERMOHONAN'
      : data.jenisSurat === 'Surat Sakit'
      ? 'SURAT KETERANGAN SAKIT'
      : String(data.jenisSurat || 'SURAT RESMI').toUpperCase());

  const replacements: Record<string, string> = {
    judul_surat: judulSurat,
    jenis_surat: data.jenisSurat,
    nomor_surat: displayNomor,
    nomor: displayNomor,
    dasar: data.dasar || '-',
    kepada: formattedRecipients,
    penerima: formattedRecipients,
    penerima_surat: formattedRecipients,
    penerima_tugas: formattedRecipients,
    untuk: (data.jenisSurat === 'Surat Izin' ? data.keterangan || data.judulTugas : data.judulTugas) || '-',
    judul_tugas: (data.jenisSurat === 'Surat Izin' ? data.keterangan || data.judulTugas : data.judulTugas) || '-',
    perihal: data.judulTugas || data.keterangan || '-',
    tempat_tujuan: data.tempatTugas || data.alamatTujuan || '-',
    tempat_tugas: data.tempatTugas || data.alamatTujuan || '-',
    tempat: data.tempatTugas || data.alamatTujuan || '-',
    alamat_tujuan: data.alamatTujuan || data.tempatTugas || 'di Tempat',
    banyaknya: data.banyaknya || '1 (Satu) Berkas',
    lampiran: data.lampiran || '-',
    hari_tanggal: hariTanggal,
    tanggal: hariTanggal,
    waktu: data.waktu || (data.jenisSurat === 'Surat Izin' ? '-' : '08.00 WIB s/d selesai'),
    keterangan: data.keterangan || '-',
    pembuka: interpolateLetterText(formatTemplate?.introParagraph, data, data.kop.namaSekolah),
    penutup: interpolateLetterText(formatTemplate?.closingParagraph, data, data.kop.namaSekolah),
    pembuat_surat: data.pembuatSurat || '-',
    ditetapkan_di: data.ditetapkanDi || 'Teluk',
    tanggal_tetap: tanggalTetap,
    pada_tanggal: tanggalTetap,
    kepala_sekolah: data.namaKepalaSekolah || '-',
    nip_kepsek: data.nipKepalaSekolah || '-',
    nama_sekolah: data.kop.namaSekolah || ''
  };

  const xmlTargets = Object.keys(zip.files).filter(
    name => /^word\/(document|header\d+|footer\d+)\.xml$/i.test(name)
  );

  for (const xmlPath of xmlTargets) {
    const fileObj = zip.file(xmlPath);
    if (!fileObj) continue;
    const rawXml = await fileObj.async('string');
    const updatedXml = replacePlaceholdersInXmlString(rawXml, replacements);
    zip.file(xmlPath, updatedXml);
  }

  const outBlob = await zip.generateAsync({ type: 'blob' });
  const safeRecipient = (plainRecipients || 'Dokumen').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);
  const filename = `${String(data.jenisSurat).replace(/\s+/g, '_')}_${safeRecipient}_${data.tanggalMulai || 'A4'}.docx`;
  triggerBlobDownload(outBlob, filename);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
