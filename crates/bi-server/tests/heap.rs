//! Freed memory leaves the process. In a test program of its own: the memory of
//! the whole process is what it measures, and the server's other tests take and
//! give back memory at the same time.
#![cfg(all(target_os = "linux", target_env = "gnu"))]

#[path = "../src/heap.rs"]
mod heap;

fn resident_kib() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let line = status.lines().find(|line| line.starts_with("VmRSS:"))?;
    line.split_whitespace().nth(1)?.parse().ok()
}

/// The block kept at the end pins the top of the heap, so glibc cannot shrink
/// it by itself: only the call can return the pages below.
#[test]
fn freed_blocks_leave_the_process() {
    const BLOCK: usize = 1024;
    const BLOCKS: usize = 64 * 1024;
    let mut blocks: Vec<Vec<u8>> = (0..BLOCKS).map(|_| vec![1; BLOCK]).collect();
    let last = blocks.pop();
    drop(blocks);
    let held = resident_kib().unwrap();

    heap::give_back();

    let left = resident_kib().unwrap();
    assert!(left + 32 * 1024 < held, "{held} KiB before, {left} after");
    drop(last);
}
