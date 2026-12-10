//! Tray icon variants, drawn from the app icon at runtime: an unread dot, a dimmed offline look,
//! a "!" for a paused server and a few frames of a heart floating up. Pure pixel maths, no assets.

/// An RGBA image.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rgba {
    pub w: u32,
    pub h: u32,
    pub px: Vec<u8>,
}

const DOT: [u8; 3] = [0xff, 0x6a, 0x92];
const DOT_LINE: [u8; 3] = [0x6a, 0x1a, 0x34];
const BANG: [u8; 3] = [0xff, 0xc7, 0x2c];
const BANG_LINE: [u8; 3] = [0x3a, 0x24, 0x10];
const HEART: [&str; 6] = [
    ".xx.xx.", "xxxxxxx", "xxxxxxx", ".xxxxx.", "..xxx..", "...x...",
];

/// Number of frames in the incoming-heart animation.
pub const HEART_FRAMES: usize = 4;

impl Rgba {
    fn put(&mut self, x: i32, y: i32, c: [u8; 3]) {
        if x < 0 || y < 0 || x as u32 >= self.w || y as u32 >= self.h {
            return;
        }
        let i = ((y as u32 * self.w + x as u32) * 4) as usize;
        self.px[i..i + 3].copy_from_slice(&c);
        self.px[i + 3] = 255;
    }

    /// A pixel's RGBA, for tests.
    #[cfg(test)]
    pub fn at(&self, x: u32, y: u32) -> [u8; 4] {
        let i = ((y * self.w + x) * 4) as usize;
        [self.px[i], self.px[i + 1], self.px[i + 2], self.px[i + 3]]
    }

    /// Size of one "art pixel", so marks scale with the icon.
    fn unit(&self) -> i32 {
        (self.w.min(self.h) / 16).max(1) as i32
    }

    fn block(&mut self, x: i32, y: i32, c: [u8; 3]) {
        let u = self.unit();
        for dy in 0..u {
            for dx in 0..u {
                self.put(x * u + dx, y * u + dy, c);
            }
        }
    }

    /// Fill a grid pattern in art pixels with a one-pixel outline around it.
    fn stamp(&mut self, rows: &[&str], ox: i32, oy: i32, fill: [u8; 3], line: [u8; 3]) {
        let on = |x: i32, y: i32| -> bool {
            y >= 0
                && x >= 0
                && rows
                    .get(y as usize)
                    .and_then(|r| r.as_bytes().get(x as usize))
                    .is_some_and(|&b| b == b'x')
        };
        let h = rows.len() as i32;
        let w = rows.iter().map(|r| r.len()).max().unwrap_or(0) as i32;
        for y in -1..=h {
            for x in -1..=w {
                if on(x, y) {
                    self.block(ox + x, oy + y, fill);
                } else if (-1..=1).any(|dy| (-1..=1).any(|dx| on(x + dx, y + dy))) {
                    self.block(ox + x, oy + y, line);
                }
            }
        }
    }
}

/// Greyed out and half transparent.
pub fn dimmed(base: &Rgba) -> Rgba {
    let mut out = base.clone();
    for p in out.px.as_chunks_mut::<4>().0 {
        let grey = ((p[0] as u32 * 30 + p[1] as u32 * 59 + p[2] as u32 * 11) / 100) as u8;
        for c in &mut p[..3] {
            *c = ((*c as u32 + grey as u32) / 2) as u8;
        }
        p[3] = (p[3] as u32 * 55 / 100) as u8;
    }
    out
}

/// A small pink dot in the top-right corner.
pub fn with_dot(base: &Rgba) -> Rgba {
    let mut out = base.clone();
    out.stamp(&[".xx.", "xxxx", "xxxx", ".xx."], 11, 1, DOT, DOT_LINE);
    out
}

/// Dimmed, with an amber "!" in the bottom-right corner.
pub fn with_bang(base: &Rgba) -> Rgba {
    let mut out = dimmed(base);
    out.stamp(
        &["xx", "xx", "xx", "xx", "..", "xx"],
        12,
        8,
        BANG,
        BANG_LINE,
    );
    out
}

/// One frame of a heart floating up over the icon.
pub fn heart_frame(base: &Rgba, frame: usize) -> Rgba {
    let mut out = base.clone();
    let y = [8, 6, 4, 2][frame % HEART_FRAMES];
    out.stamp(&HEART, 5, y, DOT, DOT_LINE);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plain(w: u32, h: u32) -> Rgba {
        Rgba {
            w,
            h,
            px: [20, 20, 40, 255].repeat((w * h) as usize),
        }
    }

    #[test]
    fn dimming_keeps_size_and_halves_alpha() {
        let d = dimmed(&plain(32, 32));
        assert_eq!(d.px.len(), 32 * 32 * 4);
        assert_eq!(d.at(0, 0)[3], 140);
    }

    #[test]
    fn dot_goes_top_right_and_leaves_the_rest() {
        let base = plain(32, 32);
        let d = with_dot(&base);
        assert_eq!(&d.at(26, 4)[..3], &DOT);
        assert_eq!(d.at(2, 28), base.at(2, 28));
    }

    #[test]
    fn bang_is_drawn_on_a_dimmed_icon() {
        let b = with_bang(&plain(32, 32));
        assert_eq!(&b.at(25, 17)[..3], &BANG);
        assert_eq!(b.at(2, 2)[3], 140);
    }

    #[test]
    fn heart_rises_frame_by_frame() {
        let base = plain(32, 32);
        let top = |img: &Rgba| {
            (0..32)
                .find(|&y| (0..32).any(|x| img.at(x, y)[..3] == DOT_LINE))
                .unwrap()
        };
        let tops: Vec<u32> = (0..HEART_FRAMES)
            .map(|f| top(&heart_frame(&base, f)))
            .collect();
        assert!(tops.windows(2).all(|w| w[1] < w[0]), "{tops:?}");
    }

    #[test]
    fn marks_scale_with_the_icon_and_stay_inside_it() {
        for size in [16, 32, 64] {
            let img = heart_frame(&with_bang(&with_dot(&plain(size, size))), 3);
            assert_eq!(img.px.len(), (size * size * 4) as usize);
        }
    }
}
