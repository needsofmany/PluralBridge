"""Generate a Markdown catalog from an SSMS SQL Server schema-only snapshot."""
from collections import defaultdict
from datetime import datetime
from pathlib import Path
import argparse
import hashlib
import re


GROUPS = {
    'Accounts, authentication and security': {
        'pb_accounts':'Account identity and verification state.', 'pb_account_statuses':'Account status lookup.',
        'pb_account_credentials':'Account credential hashes and algorithm metadata.', 'pb_account_codes':'Verification code lifecycle.',
        'pb_account_code_delivery_outbox':'Code delivery outbox.', 'pb_account_sessions':'Account sessions and activity.',
        'pb_account_audit_events':'Account and object audit events.', 'pb_account_settings':'Account preferences and settings.',
        'pb_account_avatars':'Account avatar assets.',
    },
    'Plural map anchors and placement': {
        'pb_systems':'System anchors.', 'pb_groups':'Group anchors and source hierarchy metadata.', 'pb_places':'Place anchors.',
        'pb_members':'Member anchors and profile attributes.', 'pb_account_object_links':'Account-to-object links.',
        'pb_account_object_placements':'Account-scoped parent and child object placements.',
    },
    'Relationships, metadata and custom fields': {
        'pb_anchor_relationships':'Relationships between anchors and their associated policies.',
        'pb_myself_relationship_policies':'Relationship policies for an account and object.',
        'pb_custom_fields':'Custom field definitions and ownership.', 'pb_field_type_codes':'Custom field type lookup.',
    },
    'Membership, roles and visibility': {
        'pb_object_memberships':'Account membership of typed objects.', 'pb_object_membership_roles':'Roles assigned to object memberships.',
        'pb_roles':'Role lookup.', 'pb_system_membership_statuses':'Membership status lookup.',
        'pb_anchor_visibility_permissions':'Anchor visibility and permission rules.',
        'pb_member_visibility_permissions':'Member visibility and permission rules.',
        'pb_visibility_types':'Visibility type lookup.', 'pb_privacy_buckets':'Privacy bucket definitions.',
    },
    'Fronting, notes and member assets': {
        'pb_front_history':'Fronting records and anchor context.', 'pb_notes':'Note content and metadata.',
        'pb_member_notes':'Member-to-note associations.', 'pb_member_avatars':'Member avatar assets.',
    },
    'Import, source fidelity and provenance': {
        'pb_source_systems':'Source application lookup.', 'pb_import_batches':'Import batch metadata.',
        'pb_source_records':'Source record payloads and metadata.', 'pb_source_id_map':'Source identifier mappings.',
        'pb_model_provenance':'Model source and mapping provenance.',
    },
}


def read_sql(path):
    data = path.read_bytes()
    if data.startswith((b'\xff\xfe', b'\xfe\xff')):
        return data.decode('utf-16')
    return data.decode('utf-8-sig')


def identifiers(value):
    return re.findall(r'\[([^]]+)\]', value)


def catalog(sql):
    tables = {}
    for name, body in re.findall(r'(?ims)^CREATE TABLE \[dbo\]\.\[([^]]+)\]\(\s*\n(.*?)^GO\s*$', sql):
        columns = []
        for line in body.splitlines():
            if not re.match(r'\s*\[[^]]+\]\s+\[[^]]+\]', line): continue
            m = re.fullmatch(r'\s*\[([^]]+)\]\s+\[([^]]+)\](\([^)]*\))?\s+(NOT NULL|NULL),?\s*', line)
            if not m: raise ValueError(f'Unsupported column declaration: {name}: {line}')
            col, typ, args, nullable = m.groups()
            columns.append((col, typ+(args or ''), nullable == 'NULL'))
        keys = []
        for match in re.finditer(r'(?is)CONSTRAINT\s+\[([^]]+)\]\s+(PRIMARY KEY|UNIQUE)\s+(?:NONCLUSTERED|CLUSTERED)\s*\((.*?)\)WITH', body):
            key, kind, fields = match.groups()
            keys.append((key, kind, identifiers(fields)))
        if not columns or not any(k[1]=='PRIMARY KEY' for k in keys):
            raise ValueError(f'Incomplete table definition: {name}')
        tables[name] = {'columns':columns,'keys':keys,'foreign':[],'defaults':{},'checks':[],'indexes':[]}
    for b in re.split(r'(?im)^GO\s*$',sql):
        fk = re.search(r'(?is)^ALTER TABLE\s+\[dbo\]\.\[([^]]+)\]\s+WITH CHECK ADD\s+CONSTRAINT\s+\[([^]]+)\]\s+FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+\[dbo\]\.\[([^]]+)\]\s*\(([^)]+)\)(.*)', b.strip())
        if fk:
            name,key,cols,target,targetcols,tail=fk.groups()
            tables[name]['foreign'].append((key,identifiers(cols),target,identifiers(targetcols),tail.strip()))
            continue
        default = re.match(r'(?is)^ALTER TABLE\s+\[dbo\]\.\[([^]]+)\]\s+ADD\s+(?:CONSTRAINT\s+\[[^]]+\]\s+)?DEFAULT\s+(.+?)\s+FOR\s+\[([^]]+)\]\s*;?\s*$',b.strip())
        if default:
            name,expr,col=default.groups(); tables[name]['defaults'][col]=re.sub(r'\s+',' ',expr.strip()); continue
        check = re.match(r'(?is)^ALTER TABLE\s+\[dbo\]\.\[([^]]+)\]\s+WITH CHECK ADD\s+CONSTRAINT\s+\[([^]]+)\]\s+CHECK\b',b.strip())
        if check:
            name,key=check.groups(); tables[name]['checks'].append(key); continue
        idx = re.search(r'(?im)^CREATE\s+(UNIQUE\s+)?(?:NONCLUSTERED|CLUSTERED)\s+INDEX\s+\[([^]]+)\]\s+ON\s+\[dbo\]\.\[([^]]+)\]',b)
        if idx:
            unique,key,name=idx.groups(); tables[name]['indexes'].append((key,bool(unique)))
    objects=defaultdict(list)
    for kind,name in re.findall(r'(?im)^\s*CREATE\s+(?:OR\s+ALTER\s+)?(VIEW|FUNCTION|PROC(?:EDURE)?|TYPE)\s+\[dbo\]\.\[([^]]+)\]',sql):
        objects['PROCEDURE' if kind.upper().startswith('PROC') else kind.upper()].append(name)
    # Refuse incomplete extraction or an unclassified new table rather than silently omit it.
    assert len(tables)==len(re.findall(r'(?im)^CREATE TABLE \[dbo\]\.\[[^]]+\]',sql))
    assert sum(len(v['foreign']) for v in tables.values())==len(re.findall(r'(?im)^ALTER TABLE \[dbo\]\.\[[^]]+\].*FOREIGN KEY',sql))
    assert sum(len(v['checks']) for v in tables.values())==len(re.findall(r'(?im)^ALTER TABLE \[dbo\]\.\[[^]]+\].*ADD\s+CONSTRAINT\s+\[[^]]+\]\s+CHECK\b',sql))
    assert sum(len(v['indexes']) for v in tables.values())==len(re.findall(r'(?im)^CREATE\s+(?:UNIQUE\s+)?(?:NONCLUSTERED|CLUSTERED)\s+INDEX\s+\[[^]]+\]\s+ON\s+\[dbo\]',sql))
    classified=[name for group in GROUPS.values() for name in group]
    if set(classified)!=set(tables) or len(classified)!=len(set(classified)):
        raise ValueError('Update domain grouping for changed table catalog.')
    for name,t in tables.items():
        cols={c[0] for c in t['columns']}
        assert set(t['defaults'])<=cols
        for _,_,keys in t['keys']: assert set(keys)<=cols
        for _,keys,target,targetkeys,_ in t['foreign']:
            assert set(keys)<=cols and set(targetkeys)<={c[0] for c in tables[target]['columns']}
    return tables,objects


def markdown(sql_path):
    sql=read_sql(sql_path)
    tables,objects=catalog(sql)
    snapshot=re.search(r'Object:\s+Database\s+\[([^]]+)\]\s+Script Date:\s*([^*]+?)\s*\*',sql)
    if not snapshot: raise ValueError('Missing database snapshot header')
    database, stamp=snapshot.groups()
    when=datetime.strptime(stamp, '%m/%d/%Y %I:%M:%S %p')
    date_label=f'{when:%B} {when.day}, {when.year}'
    source_name=f'{database}-{when:%m%d%y}.sql'
    ncolumns=sum(len(x['columns']) for x in tables.values())
    nfks=sum(len(x['foreign']) for x in tables.values())
    checks=sum(len(x['checks']) for x in tables.values())
    idx=sum(len(x['indexes']) for x in tables.values())
    digest=hashlib.sha256(sql_path.read_bytes()).hexdigest()
    out=['# PluralBridge SQL Server Data Store', '',
         '## Scope', '', f'Alpha schema snapshot: **{date_label}** (`{database}`).', '',
         'This catalog documents the physical SQL Server implementation from the supplied schema script. The table groups are editorial classifications. Object references without a declared foreign key are represented by their actual columns.', '',
         f'- {len(tables)} physical tables; {ncolumns} columns; {nfks} declared foreign keys.',
         f'- {len(objects["VIEW"])} views; {len(objects["FUNCTION"])} function; {len(objects["TYPE"])} table types; {len(objects["PROCEDURE"])} stored procedures.',
         f'- {checks} check constraints; {idx} separately created indexes, in addition to primary and unique constraints.', '',
         '[Download SQL schema snapshot](script.sql)', '', '[View data store relationship diagram](diagram-viewer.html?v=4)', '',
         '[Download supplied diagram](PluralBridgeAlpha.webp)', '',
         'This snapshot describes SQL Server storage. The public API contract and relationship engine are documented separately. Actual SQL constraint predicates, index options and stored procedure implementations are available in the downloadable source script.', '']
    for group, entries in GROUPS.items():
        out.extend(['## '+group,''])
        for name,desc in entries.items():
            t=tables[name]; pk={c for _,k,cols in t['keys'] if k=='PRIMARY KEY' for c in cols}; fk={c for _,cols,_,_,_ in t['foreign'] for c in cols}
            out.extend(['### '+name,'',desc,'','| Column | SQL type | Nullable | Key / default |','|---|---|---|---|'])
            for col,typ,null in t['columns']:
                metadata=[]
                if col in pk: metadata.append('PK')
                if col in fk: metadata.append('FK')
                if col in t['defaults']: metadata.append('Default: `'+t['defaults'][col]+'`')
                out.append(f'| `{col}` | `{typ}` | {"Yes" if null else "No"} | {"; ".join(metadata) or "—"} |')
            out.extend(['','**Keys and constraints**',''])
            for key,kind,cols in t['keys']:
                out.append(f'- `{key}` — {kind}: '+', '.join(f'`{c}`' for c in cols)+'.')
            for key,cols,target,targetcols,tail in t['foreign']:
                out.append(f'- `{key}` — '+', '.join(f'`{c}`' for c in cols)+f' → `{target}` ('+', '.join(f'`{c}`' for c in targetcols)+')'+(f' {tail}' if tail else '')+'.')
            for key in t['checks']: out.append(f'- `{key}` — check constraint.')
            if t['indexes']:
                out.extend(['','**Additional indexes**',''])
                for key,unique in t['indexes']: out.append(f'- `{key}`'+(' — unique.' if unique else '.'))
            out.append('')
    out.extend(['## Additional database objects','', 'Names of additional objects defined by the SQL snapshot. The public REST endpoints are documented separately.',''])
    for key,label in [('TYPE','Table types'),('VIEW','Views'),('FUNCTION','Functions'),('PROCEDURE','Stored procedures')]:
        out.extend(['### '+label,'']); out += ['- `'+name+'`' for name in sorted(objects[key])]; out.append('')
    out.extend(['## Provenance','', f'Source: `{source_name}`, exported {stamp} (timestamp recorded in the supplied script).', '', 'The downloadable `script.sql` retains the supplied SQL bytes. SHA-256:', '', '`'+digest+'`', '', 'The relationship diagram is the supplied `PluralBridgeAlpha.webp` image. The generated graph uses declared SQL foreign keys; polymorphic object links may have no physical foreign-key edge.'])
    return '\n'.join(out)+'\n'


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sql',type=Path,required=True); parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args(); args.output.write_text(markdown(args.sql),encoding='utf-8',newline='\n')
