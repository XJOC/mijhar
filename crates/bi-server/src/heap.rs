//! Gives freed memory back to the system. glibc keeps the pages of freed
//! blocks for the next burst, and after a busy minute that is most of what a
//! quiet server holds.

/// Returns the whole free pages of every arena to the kernel. At the end of the
/// memory check's load this took five milliseconds, and one or two at any other
/// time, so a busy server can afford it too. Only glibc needs to be asked:
/// elsewhere this does nothing.
pub(crate) fn give_back() {
    #[cfg(all(target_os = "linux", target_env = "gnu"))]
    {
        // SAFETY: the signature is the one in glibc's `malloc.h`. The call
        // takes each arena's own lock and touches free blocks only, so any
        // thread may make it at any time.
        unsafe extern "C" {
            safe fn malloc_trim(pad: usize) -> std::ffi::c_int;
        }
        malloc_trim(0);
    }
}

#[cfg(all(test, target_os = "linux", target_env = "gnu"))]
mod tests {
    use super::*;

    fn resident_kib() -> u64 {
        let status = std::fs::read_to_string("/proc/self/status").unwrap();
        let line = status.lines().find(|l| l.starts_with("VmRSS:")).unwrap();
        line.split_whitespace().nth(1).unwrap().parse().unwrap()
    }

    /// The block kept at the end pins the top of the heap, so glibc cannot
    /// shrink it by itself: only the call can return the pages below.
    #[test]
    fn freed_blocks_leave_the_process() {
        const BLOCK: usize = 1024;
        const BLOCKS: usize = 64 * 1024;
        let mut blocks: Vec<Vec<u8>> = (0..BLOCKS).map(|_| vec![1; BLOCK]).collect();
        let last = blocks.pop();
        drop(blocks);
        let held = resident_kib();

        give_back();

        let left = resident_kib();
        assert!(left + 32 * 1024 < held, "{held} KiB before, {left} after");
        drop(last);
    }
}
