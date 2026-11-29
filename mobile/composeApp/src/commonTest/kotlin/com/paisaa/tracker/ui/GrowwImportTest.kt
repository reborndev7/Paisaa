package com.paisaa.tracker.ui

import kotlin.test.Test
import kotlin.test.assertEquals

class GrowwImportTest {
    @Test fun csvStocks() {
        val s = parseStocks(parseCsv("Stock Name,ISIN,Quantity,Average buy price,Closing value\n\"ASIAN PAINTS LIMITED\",ine021a01026,10,\"2,950.50\",31000\nJUNK,,0,1,1\n"))
        assertEquals(1, s.size)
        assertEquals("ASIAN PAINTS LIMITED", s[0].name); assertEquals("INE021A01026", s[0].isin)
        assertEquals(2950.5, s[0].avgBuyPrice); assertEquals(31000.0, s[0].currentValue)
    }

    @Test fun xlsxSheetFunds() {
        val shared = listOf("Scheme Name", "Folio No.", "Units", "XIRR", "PPFAS Flexi Cap &amp; more")
        val xml = """<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Holdings statement</t></is></c></row>
            <row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="s"><v>1</v></c><c r="C3" t="s"><v>2</v></c><c r="D3" t="s"><v>3</v></c></row>
            <row r="4"><c r="A4" t="s"><v>4</v></c><c r="B4"><v>4989</v></c><c r="C4"><v>12.5</v></c><c r="D4" t="str"><v>15.2%</v></c></row></sheetData>"""
        val f = parseFunds(rowsFromGrids(listOf(sheetGrid(xml, shared)), listOf("fund", "scheme", "units", "folio")))
        assertEquals(1, f.size)
        assertEquals("PPFAS Flexi Cap & more", f[0].fundName); assertEquals("4989", f[0].folioNo)
        assertEquals(12.5, f[0].units); assertEquals(0.152, f[0].xirr!!, 1e-9)
    }
}
