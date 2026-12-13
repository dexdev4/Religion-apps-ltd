package com.religionapps.scriptureyear;

import static org.junit.Assert.assertEquals;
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
}
