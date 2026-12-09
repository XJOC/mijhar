//! The folder tree in memory. One read of `folders` answers every question
//! about what is above and below a folder. A folder without a parent is a
//! project.
//!
//! The store keeps the tree free of cycles and no deeper than `MAX_DEPTH`;
//! every walk here still stops at that depth, so a row written by hand cannot
//! make one run forever.

use std::collections::HashMap;

use crate::models::Folder;

/// Folders from a root down to the deepest folder, both counted.
pub const MAX_DEPTH: usize = 20;

/// Folders the whole instance may hold.
pub const MAX_FOLDERS: usize = 5000;

#[derive(Debug, Default)]
pub struct FolderTree {
    folders: HashMap<i64, Folder>,
    /// The ids under each parent (`None` for the roots), in display order.
    children: HashMap<Option<i64>, Vec<i64>>,
}

impl FolderTree {
    /// `folders` in display order, as `repos::folders::list_all` returns them.
    pub fn new(folders: Vec<Folder>) -> Self {
        let mut children: HashMap<Option<i64>, Vec<i64>> = HashMap::new();
        for folder in &folders {
            children
                .entry(folder.parent_id)
                .or_default()
                .push(folder.id);
        }
        let folders = folders.into_iter().map(|f| (f.id, f)).collect();
        Self { folders, children }
    }

    pub fn len(&self) -> usize {
        self.folders.len()
    }

    pub fn is_empty(&self) -> bool {
        self.folders.is_empty()
    }

    pub fn get(&self, id: i64) -> Option<&Folder> {
        self.folders.get(&id)
    }

    /// The projects, in display order.
    pub fn roots(&self) -> impl Iterator<Item = &Folder> {
        self.under(None)
    }

    /// The folders directly in `id`, in display order.
    pub fn children(&self, id: i64) -> impl Iterator<Item = &Folder> {
        self.under(Some(id))
    }

    fn under(&self, parent: Option<i64>) -> impl Iterator<Item = &Folder> {
        self.children
            .get(&parent)
            .into_iter()
            .flatten()
            .filter_map(|id| self.get(*id))
    }

    /// The folder, then each folder above it up to its project. Empty for an
    /// id the tree does not hold.
    pub fn path(&self, id: i64) -> impl Iterator<Item = &Folder> {
        std::iter::successors(self.get(id), |folder| {
            folder.parent_id.and_then(|parent| self.get(parent))
        })
        .take(MAX_DEPTH)
    }

    /// The project the folder is in; a project is its own.
    pub fn project_of(&self, id: i64) -> Option<&Folder> {
        self.path(id).last()
    }

    /// 1 for a project, 0 for an id the tree does not hold.
    pub fn depth(&self, id: i64) -> usize {
        self.path(id).count()
    }

    /// Levels of the folder and what is in it: 1 for one with no folders.
    pub fn height(&self, id: i64) -> usize {
        let mut level = vec![id];
        let mut height = 0;
        while !level.is_empty() && height <= MAX_DEPTH {
            height += 1;
            level = level
                .iter()
                .flat_map(|id| self.children(*id))
                .map(|folder| folder.id)
                .collect();
        }
        height
    }
}

#[cfg(test)]
mod tests {
    use sqlx::types::chrono::NaiveDateTime;

    use super::*;

    fn folder(id: i64, parent_id: Option<i64>) -> Folder {
        Folder {
            id,
            parent_id,
            name: format!("folder {id}"),
            sort_order: 0,
            created_at: NaiveDateTime::default(),
        }
    }

    fn ids<'a>(folders: impl Iterator<Item = &'a Folder>) -> Vec<i64> {
        folders.map(|f| f.id).collect()
    }

    /// 1 and 5 are projects; 2 and 4 are in 1, and 3 is in 2.
    fn tree() -> FolderTree {
        FolderTree::new(vec![
            folder(5, None),
            folder(1, None),
            folder(2, Some(1)),
            folder(3, Some(2)),
            folder(4, Some(1)),
        ])
    }

    #[test]
    fn roots_and_children_keep_the_given_order() {
        let tree = tree();
        assert_eq!(ids(tree.roots()), [5, 1]);
        assert_eq!(ids(tree.children(1)), [2, 4]);
        assert_eq!(ids(tree.children(3)), Vec::<i64>::new());
        assert_eq!((tree.len(), tree.is_empty()), (5, false));
    }

    #[test]
    fn a_path_runs_from_the_folder_to_its_project() {
        let tree = tree();
        assert_eq!(ids(tree.path(3)), [3, 2, 1]);
        assert_eq!(tree.project_of(3).map(|f| f.id), Some(1));
        assert_eq!(tree.project_of(5).map(|f| f.id), Some(5));
        assert_eq!((tree.depth(3), tree.depth(1), tree.depth(99)), (3, 1, 0));
        assert_eq!((tree.height(1), tree.height(2), tree.height(5)), (3, 2, 1));
    }

    #[test]
    fn a_cycle_written_by_hand_does_not_loop() {
        let tree = FolderTree::new(vec![folder(1, Some(2)), folder(2, Some(1))]);
        assert_eq!(tree.depth(1), MAX_DEPTH);
        assert_eq!(tree.height(1), MAX_DEPTH + 1);
    }
}
