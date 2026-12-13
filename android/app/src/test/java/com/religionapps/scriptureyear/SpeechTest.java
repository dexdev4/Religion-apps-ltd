package com.religionapps.scriptureyear;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.List;

import org.junit.Test;

public class SpeechTest {
    @Test
    public void shortTextIsOnePiece() {
        assertEquals(List.of("In the beginning."), Speech.split("  In the beginning.  ", 100));
    }

    @Test
    public void longTextSplitsAtSentencesWithinTheLimit() {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 40; i++) text.append("And God saw that it was good. ");
        List<String> parts = Speech.split(text.toString(), 100);
        assertTrue(parts.size() > 1);
        for (String p : parts) {
            assertTrue(p.length() <= 100);
            assertTrue(p, p.endsWith("."));
        }
        assertEquals(text.toString().trim(), String.join(" ", parts));
    }

    @Test
    public void utteranceIdsRoundTrip() {
        Speech.Id last = Speech.Id.parse(new Speech.Id(7, 30, 1, true).toString());
        assertEquals(7, last.token);
        assertEquals(30, last.index);
        assertEquals(1, last.piece);
        assertTrue(last.last);
        Speech.Id mid = Speech.Id.parse(new Speech.Id(-3, 0, 0, false).toString());
        assertEquals(-3, mid.token);
        assertFalse(mid.last);
    }

    @Test
    public void foreignUtteranceIdsAreIgnored() {
        assertNull(Speech.Id.parse(null));
        assertNull(Speech.Id.parse("7:last"));
        assertNull(Speech.Id.parse("a:b:c"));
    }
}
