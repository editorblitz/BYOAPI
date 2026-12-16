/**
 * Picks a default chart title that clears the NGI logo.
 *
 * The title starts 3% in from the left of the 750px chart and the logo's left
 * edge is 110px in from the right, so a line has about 600px. Lines are
 * measured in the chart's own title font instead of counted in characters,
 * because "Transco Zone 5 St. 165" and "Henry Hub" are very different widths.
 *
 *   ChartTitleFit.choose(oneLine, [[line1, line2], ...], fontFamily)
 *
 * Returns { line1, line2 }: the one-line title if it fits at the one-line
 * size, else the first two-line split whose lines both fit, else the title
 * broken at the word that leaves the two lines closest in width.
 */
const ChartTitleFit = {
    AVAILABLE_PX: 600,
    ONE_LINE_PX: 24,     // title font sizes used by the chart pages
    TWO_LINE_PX: 21,
    ctx: null,

    width: function(text, sizePx, fontFamily) {
        if (!this.ctx) this.ctx = document.createElement('canvas').getContext('2d');
        this.ctx.font = `bold ${sizePx}px ${fontFamily || 'sans-serif'}`;
        return this.ctx.measureText(text).width;
    },

    fits: function(text, sizePx, fontFamily) {
        return this.width(text, sizePx, fontFamily) <= this.AVAILABLE_PX;
    },

    choose: function(oneLine, splits, fontFamily) {
        if (this.fits(oneLine, this.ONE_LINE_PX, fontFamily)) return { line1: oneLine, line2: '' };
        for (const [line1, line2] of splits) {
            if (this.fits(line1, this.TWO_LINE_PX, fontFamily) && this.fits(line2, this.TWO_LINE_PX, fontFamily)) {
                return { line1, line2 };
            }
        }
        return this.balanced(oneLine, fontFamily);
    },

    // Break between two words so the longer line is as short as it can be
    balanced: function(text, fontFamily) {
        const words = text.split(/\s+/);
        let best = null;
        for (let i = 1; i < words.length; i++) {
            const line1 = words.slice(0, i).join(' ');
            const line2 = words.slice(i).join(' ');
            const longest = Math.max(this.width(line1, this.TWO_LINE_PX, fontFamily),
                                     this.width(line2, this.TWO_LINE_PX, fontFamily));
            if (!best || longest < best.longest) best = { line1, line2, longest };
        }
        return best ? { line1: best.line1, line2: best.line2 } : { line1: text, line2: '' };
    }
};
