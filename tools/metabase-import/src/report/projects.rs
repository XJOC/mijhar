//! The databases part of the report: the ones the import creates, the ones it
//! uses, and those of Metabase it could not make one for. A mijhar database
//! is a `projects` row, so the code calls it a project.

use std::fmt::{self, Formatter};

use crate::projects::{NewProject, Refusal, Refused, Resolved};

/// Where the admin types the password the import never has.
const SET_PASSWORD: &str = "اكتب كلمة مرور كل قاعدة جديدة من شاشة الإدارة، ثم اختبر الاتصال.";

const TUNNEL: &str = "قاعدتها في Metabase تتصل عبر نفق SSH، فقد لا يصل مِجهَر إلى هذا العنوان \
    إلا بالنفق. الحل رابط في متغير بيئة يُربط بـ--map، أو قاعدة على `env_url_key`.";

pub(super) fn section(f: &mut Formatter<'_>, projects: &Resolved, applied: bool) -> fmt::Result {
    writeln!(f, "\n## القواعد\n")?;
    if !projects.listed {
        writeln!(
            f,
            "التصدير قديم ولا يحوي databases.json، فلا تُنشأ قواعد ولا تُبحث. \
             أعد التصدير بالسكربت الحالي لتُنشأ القواعد من قائمة قواعد Metabase، \
             أو مرّر --map لكل قاعدة."
        )?;
        return Ok(());
    }
    let heading = if applied {
        "قواعد جديدة (أُنشئت)"
    } else {
        "قواعد جديدة (ستُنشأ عند --apply)"
    };
    writeln!(f, "### {heading}\n")?;
    let mut any = false;
    for project in projects.new_projects() {
        any = true;
        new_project(f, project)?;
    }
    none_if(f, !any)?;
    writeln!(f, "\n### قواعد موجودة استُعملت\n")?;
    let mut any = false;
    for reused in projects.reused_projects() {
        any = true;
        writeln!(
            f,
            "* قاعدة Metabase رقم {}{} إلى القاعدة {}",
            reused.database,
            quoted(&reused.database_name),
            reused.target.slug
        )?;
    }
    none_if(f, !any)?;
    writeln!(f, "\n### قواعد Metabase التي لم تُنشأ لها قاعدة\n")?;
    for refused in &projects.refused {
        refusal(f, refused)?;
    }
    none_if(f, projects.refused.is_empty())?;
    if projects.new_projects().next().is_some() {
        writeln!(f, "\n{SET_PASSWORD}")?;
    }
    Ok(())
}

fn none_if(f: &mut Formatter<'_>, empty: bool) -> fmt::Result {
    if empty {
        writeln!(f, "لا شيء.")
    } else {
        Ok(())
    }
}

/// ` «name»`, or nothing for a database without a name.
fn quoted(name: &str) -> String {
    if name.is_empty() {
        String::new()
    } else {
        format!(" «{name}»")
    }
}

fn new_project(f: &mut Formatter<'_>, project: &NewProject) -> fmt::Result {
    let databases: Vec<String> = project.databases.iter().map(ToString::to_string).collect();
    writeln!(
        f,
        "* «{}» (قاعدة Metabase رقم {}): slug {}، العنوان {}:{}، db_name {}، المستخدم {}",
        project.name,
        databases.join(" و"),
        project.slug,
        project.host,
        project.port,
        project.db_name,
        project.user
    )?;
    if project.tunnel {
        writeln!(f, "  * تنبيه: {TUNNEL}")?;
    }
    Ok(())
}

fn refusal(f: &mut Formatter<'_>, refused: &Refused) -> fmt::Result {
    let reason = match &refused.reason {
        Refusal::Postgres => "محرك postgres: الاتصال من الشاشة غير متاح له. اربطه بـ--map \
            بقاعدة على env_url_key"
            .to_owned(),
        Refusal::Engine(Some(engine)) => {
            format!("محرك {engine} لا تدعمه شاشة الإدارة. اربطه بـ--map بقاعدة موجودة")
        }
        Refusal::Engine(None) => "التصدير لا يذكر محركه. اربطه بـ--map بقاعدة موجودة".to_owned(),
        Refusal::Field(field) => {
            format!("الحقل {field} غائب أو خارج حدود الشاشة. أنشئ القاعدة باليد واربطها بـ--map")
        }
    };
    writeln!(
        f,
        "* قاعدة Metabase رقم {}{}: {reason}",
        refused.database,
        quoted(&refused.database_name)
    )
}
