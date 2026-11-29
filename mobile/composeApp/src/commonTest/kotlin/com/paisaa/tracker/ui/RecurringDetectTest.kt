package com.paisaa.tracker.ui

import com.paisaa.tracker.data.Expense
import kotlin.test.Test
import kotlin.test.assertEquals

class RecurringDetectTest {
    private fun e(date: String, desc: String, amt: Double, cat: String = "Bills") = Expense(date = date, description = desc, amount = amt, category = cat)

    @Test fun normalizes() {
        assertEquals("netflix", normalizeDesc("NETFLIX India Pvt. Ltd"))
        assertEquals("jio fiber postpaid", normalizeDesc("Jio Fiber Postpaid Bill #123"))
    }

    @Test fun detects() {
        val out = detectRecurring(listOf(
            e("2026-09-05", "Netflix India", 649.0), e("2026-10-05", "NETFLIX", 649.0), e("2026-11-06", "Netflix", 649.0),
            e("2026-10-01", "Swiggy order", 400.0, "Bills"), e("2026-11-01", "Swiggy order", 400.0, "Bills"), // skip pattern
            e("2026-10-02", "Gym", 1500.0, "Food"), e("2026-11-02", "Gym", 1500.0, "Food"),                   // skip category
            e("2026-11-03", "One off", 900.0),
        ))
        assertEquals(1, out.size)
        with(out[0]) { assertEquals("Netflix", name); assertEquals(3, months); assertEquals("Monthly", cadence); assertEquals(6, dom) }
    }
}
