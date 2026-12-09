//! Test helper: reads the parts of an xlsx file. The library writes them
//! deflated, and no reading library is a dependency, so this holds a small
//! inflater (after zlib's `puff.c`) and a zip directory reader.

const LENGTH_BASE: [u16; 29] = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
    163, 195, 227, 258,
];
const LENGTH_EXTRA: [u8; 29] = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE: [u16; 30] = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
    2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA: [u8; 30] = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
    13,
];
const CODE_LENGTH_ORDER: [usize; 19] = [
    16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
];

struct Huffman {
    count: [u16; 16],
    symbol: Vec<u16>,
}

impl Huffman {
    fn new(lengths: &[u8]) -> Self {
        let mut count = [0u16; 16];
        for &len in lengths {
            count[usize::from(len)] += 1;
        }
        let mut offsets = [0u16; 16];
        for len in 1..15 {
            offsets[len + 1] = offsets[len] + count[len];
        }
        let mut symbol = vec![0u16; lengths.len()];
        for (sym, &len) in lengths.iter().enumerate() {
            if len != 0 {
                symbol[usize::from(offsets[usize::from(len)])] = sym as u16;
                offsets[usize::from(len)] += 1;
            }
        }
        Self { count, symbol }
    }
}

struct Reader<'a> {
    data: &'a [u8],
    pos: usize,
    bits: u32,
    held: u32,
}

impl Reader<'_> {
    fn bits(&mut self, need: u32) -> u32 {
        while self.held < need {
            self.bits |= u32::from(self.data[self.pos]) << self.held;
            self.pos += 1;
            self.held += 8;
        }
        let value = self.bits & ((1 << need) - 1);
        self.bits >>= need;
        self.held -= need;
        value
    }

    fn decode(&mut self, huffman: &Huffman) -> usize {
        let (mut code, mut first, mut index) = (0i32, 0i32, 0i32);
        for len in 1..16 {
            code |= self.bits(1) as i32;
            let count = i32::from(huffman.count[len]);
            if code - count < first {
                return usize::from(huffman.symbol[(index + (code - first)) as usize]);
            }
            index += count;
            first = (first + count) << 1;
            code <<= 1;
        }
        panic!("bad deflate code");
    }
}

pub(super) fn inflate(data: &[u8]) -> Vec<u8> {
    let mut reader = Reader {
        data,
        pos: 0,
        bits: 0,
        held: 0,
    };
    let mut out = Vec::new();
    loop {
        let last = reader.bits(1);
        match reader.bits(2) {
            0 => {
                reader.bits = 0;
                reader.held = 0;
                let len = usize::from(data[reader.pos]) | usize::from(data[reader.pos + 1]) << 8;
                out.extend_from_slice(&data[reader.pos + 4..reader.pos + 4 + len]);
                reader.pos += 4 + len;
            }
            1 => {
                let mut lengths = [8u8; 288];
                lengths[144..256].fill(9);
                lengths[256..280].fill(7);
                block(
                    &mut reader,
                    &mut out,
                    &Huffman::new(&lengths),
                    &Huffman::new(&[5; 30]),
                );
            }
            2 => {
                let (lit, dist) = dynamic_tables(&mut reader);
                block(&mut reader, &mut out, &lit, &dist);
            }
            _ => panic!("bad deflate block"),
        }
        if last == 1 {
            return out;
        }
    }
}

fn dynamic_tables(reader: &mut Reader<'_>) -> (Huffman, Huffman) {
    let nlen = reader.bits(5) as usize + 257;
    let ndist = reader.bits(5) as usize + 1;
    let ncode = reader.bits(4) as usize + 4;
    let mut lengths = [0u8; 19];
    for &slot in CODE_LENGTH_ORDER.iter().take(ncode) {
        lengths[slot] = reader.bits(3) as u8;
    }
    let code_lengths = Huffman::new(&lengths);
    let mut all = Vec::new();
    while all.len() < nlen + ndist {
        let sym = reader.decode(&code_lengths);
        match sym {
            0..=15 => all.push(sym as u8),
            16 => {
                let prev = *all.last().unwrap();
                all.extend(std::iter::repeat_n(prev, 3 + reader.bits(2) as usize));
            }
            17 => all.extend(std::iter::repeat_n(0, 3 + reader.bits(3) as usize)),
            _ => all.extend(std::iter::repeat_n(0, 11 + reader.bits(7) as usize)),
        }
    }
    (
        Huffman::new(&all[..nlen]),
        Huffman::new(&all[nlen..nlen + ndist]),
    )
}

fn block(reader: &mut Reader<'_>, out: &mut Vec<u8>, lit: &Huffman, dist: &Huffman) {
    loop {
        let sym = reader.decode(lit);
        match sym {
            0..=255 => out.push(sym as u8),
            256 => return,
            _ => {
                let i = sym - 257;
                let len =
                    usize::from(LENGTH_BASE[i]) + reader.bits(u32::from(LENGTH_EXTRA[i])) as usize;
                let d = reader.decode(dist);
                let back =
                    usize::from(DIST_BASE[d]) + reader.bits(u32::from(DIST_EXTRA[d])) as usize;
                for _ in 0..len {
                    out.push(out[out.len() - back]);
                }
            }
        }
    }
}

fn u16_at(data: &[u8], at: usize) -> usize {
    usize::from(u16::from_le_bytes([data[at], data[at + 1]]))
}

fn u32_at(data: &[u8], at: usize) -> usize {
    u32::from_le_bytes([data[at], data[at + 1], data[at + 2], data[at + 3]]) as usize
}

/// Every file in the zip, by name, inflated.
pub(super) fn parts(zip: &[u8]) -> Vec<(String, Vec<u8>)> {
    let end = zip
        .windows(4)
        .rposition(|w| w == b"PK\x05\x06")
        .expect("end of central directory");
    let count = u16_at(zip, end + 10);
    let mut at = u32_at(zip, end + 16);
    let mut parts = Vec::new();
    for _ in 0..count {
        assert_eq!(&zip[at..at + 4], b"PK\x01\x02");
        let method = u16_at(zip, at + 10);
        let size = u32_at(zip, at + 20);
        let name_len = u16_at(zip, at + 28);
        let extra_len = u16_at(zip, at + 30);
        let comment_len = u16_at(zip, at + 32);
        let local = u32_at(zip, at + 42);
        let name = String::from_utf8(zip[at + 46..at + 46 + name_len].to_vec()).unwrap();
        let start = local + 30 + u16_at(zip, local + 26) + u16_at(zip, local + 28);
        let stored = &zip[start..start + size];
        parts.push((
            name,
            if method == 8 {
                inflate(stored)
            } else {
                stored.to_vec()
            },
        ));
        at += 46 + name_len + extra_len + comment_len;
    }
    parts
}

/// One part's text, such as `xl/worksheets/sheet1.xml`.
pub(super) fn part(zip: &[u8], name: &str) -> String {
    let found = parts(zip).into_iter().find(|(n, _)| n == name);
    String::from_utf8(found.unwrap_or_else(|| panic!("no part {name}")).1).unwrap()
}
