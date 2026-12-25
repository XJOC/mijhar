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
