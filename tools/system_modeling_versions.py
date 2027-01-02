"""The five pairs documenting the evolution of the PluralBridge design."""
import html

# label, July stem, July title, January stem, January title, category
PAIRS = (
    ('Architecture', 'pluralbridge_focused_system_context_spine_note', 'Focused System Context Spine Note',
     'pluralbridge_relationship_engine_architecture', 'Relationship Engine Architecture', 'system-modeling'),
    ('Strategic direction', 'pluralbridge_reference_model_direction_note', 'Reference Model Direction Note',
     'pluralbridge_reference_model_direction_2027-01', 'Updated Reference Model Direction', 'system-modeling'),
    ('Structural models', 'pluralbridge_structural_model_examples', 'Structural Model Examples',
     'pluralbridge_plural_map_structural_models', 'Plural Map Structural Models', 'system-modeling'),
    ('Professional input', 'pluralbridge_therapist_concept_note', 'Therapist Concept Note',
     'pluralbridge_therapist_concept_note_2027-01', 'Updated Therapist Concept Note', 'subject-matter-experts'),
    ('Contribution permissions', 'pluralbridge_privilege_contribution_grant_note', 'Privilege Contribution Grant Note',
     'pluralbridge_privilege_contribution_grant_note_2027-01', 'Updated Privilege Contribution Grant Note', 'subject-matter-experts'),
)

NOTE_FILES = frozenset(stem + '.html' for pair in PAIRS for stem in (pair[1], pair[3]))


def comparison_table(prefix='', category=None):
    rows = []
    for label, old, old_title, new, new_title, section in PAIRS:
        if category and section != category:
            continue
        rows.append(f'<tr><th scope="row">{html.escape(label)}</th>'
                    f'<td><a href="{prefix}{old}.html">{html.escape(old_title)}</a></td>'
                    f'<td><a href="{prefix}{new}.html">{html.escape(new_title)}</a></td></tr>')
    return ('<div class="model-version-table-wrap" tabindex="0" role="region" aria-label="July and January document comparison">'
            '<table class="model-version-table"><thead><tr><th scope="col">Document</th>'
            '<th scope="col">July 2026</th><th scope="col">January 2027</th></tr></thead><tbody>\n' +
            '\n'.join(rows) + '\n</tbody></table></div>')


def version_banner(filename):
    for label, old, old_title, new, new_title, section in PAIRS:
        if filename == old + '.html':
            return ('<div class="model-version-banner"><span class="model-version-badge model-version-historical">July 2026 · Historical design</span>'
                    '<p>Preserved as originally written. For the January 2027 design, see '
                    f'<a href="{new}.html">{html.escape(new_title)}</a>.</p></div>')
        if filename == new + '.html':
            return ('<div class="model-version-banner"><span class="model-version-badge model-version-current">January 2027 · Design update</span>'
                    f'<p>Earlier version: <a href="{old}.html">{html.escape(old_title)}</a> (July 2026). Implementation and planned work are identified in this note.</p></div>')
    raise ValueError('Unrecognized document version: ' + filename)
