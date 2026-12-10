//! The projects and folders part of the report: the tree the import mirrors
//! from Metabase, in counts, and the collections it leaves out. A folder
//! without a parent is a project.

use std::fmt::{self, Formatter};

use crate::plan::Folders;

/// The lines among the totals.
pub(super) fn numbers(f: &mut Formatter<'_>, folders: &Folders) -> fmt::Result {
    let count = |project: bool, exists: bool| {
        let planned = folders.planned.iter();
        planned
            .filter(|folder| (folder.path.len() == 1) == project && folder.exists == exists)
            .count()
    };
    writeln!(
        f,
        "* مشاريع جديدة: {}، وموجودة من قبل: {}",
        count(true, false),
        count(true, true)
    )?;
    writeln!(
        f,
        "* مجلدات جديدة: {}، وموجودة من قبل: {}",
        count(false, false),
        count(false, true)
    )
}

pub(super) fn section(f: &mut Formatter<'_>, folders: &Folders) -> fmt::Result {
    writeln!(f, "\n## المشاريع والمجلدات\n")?;
    if folders.flat_export {
        writeln!(
            f,
            "هذا التصدير لا يذكر مكان كل مجموعة في الشجرة، فكل مجموعة صارت مشروعاً، \
             ولا تُعرف المجموعات الشخصية. أعد التصدير بالسكربت الحالي ليبقى التداخل، \
             وافعل ذلك قبل --apply: ما يُكتب من تصدير قديم لا ينتقل لاحقاً إلى مكانه في الشجرة.\n"
        )?;
    }
    if folders.planned.is_empty() {
        writeln!(f, "لا شيء.")?;
    } else {
        writeln!(
            f,
            "العدد بعد كل مجلد هو لوحاته الجديدة، ثم أسئلته الجديدة إن وُجدت.\n"
        )?;
    }
    for folder in &folders.planned {
        let name = folder.path.last().map_or("", String::as_str);
        let state = if folder.exists {
            "موجود"
        } else {
            "جديد"
        };
        let indent = "  ".repeat(folder.path.len().saturating_sub(1));
        write!(f, "{indent}* «{name}» ({state}): {}", folder.dashboards)?;
        if folder.questions > 0 {
            write!(f, "، أسئلة: {}", folder.questions)?;
        }
        writeln!(f)?;
    }
    left_out(f, folders)
}

fn left_out(f: &mut Formatter<'_>, folders: &Folders) -> fmt::Result {
    // Counted and never named: a personal collection carries its owner's
    // name.
    writeln!(
        f,
        "\n* مجموعات شخصية وما تحتها (لم تُنقل): {}",
        folders.personal
    )?;
    writeln!(
        f,
        "* مجموعات مؤرشفة وما تحتها (لم تُنقل): {}",
        folders.archived
    )?;
    if folders.merged > 0 {
        writeln!(
            f,
            "* مجموعات بالاسم نفسه تحت أب واحد صارت مجلداً واحداً: {}",
            folders.merged
        )?;
    }
    if folders.hidden_parents > 0 {
        writeln!(
            f,
            "* مجموعات أبوها ليس في التصدير: {}. صارت تحت أقرب أب فيه. إن كان حساب التصدير \
             لا يرى الأب فصدّر بحساب مدير قبل --apply.",
            folders.hidden_parents
        )?;
    }
    Ok(())
}
