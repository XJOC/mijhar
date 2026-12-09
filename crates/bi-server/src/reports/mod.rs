//! Scheduled reports: a dashboard's cards read one row at a time into small
//! fixed shapes, written once into a message, and sent to each recipient who
//! may still see them.

mod blocks;
mod email;
mod rows;
