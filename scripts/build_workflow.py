"""Assembles the importable n8n workflow from the Code-node sources in src/."""
import json, uuid, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
src = lambda f: (ROOT / 'src' / f).read_text()
nodes, conns = [], {}
CRED_HTTP = {'httpHeaderAuth': {'id': '', 'name': 'LLM API key (Authorization: Bearer ...)'}}
CRED_GMAIL = {'gmailOAuth2': {'id': '', 'name': 'Gmail account'}}

def node(name, type_, ver, pos, params, **extra):
    nodes.append({'id': str(uuid.uuid4()), 'name': name, 'type': type_, 'typeVersion': ver, 'position': pos, 'parameters': params, **extra})
def code(name, pos, file, each=False):
    p = {'jsCode': src(file)}
    if each: p['mode'] = 'runOnceForEachItem'
    node(name, 'n8n-nodes-base.code', 2, pos, p)
def link(a, b, out=0):
    conns.setdefault(a, {'main': []})
    while len(conns[a]['main']) <= out: conns[a]['main'].append([])
    conns[a]['main'][out].append({'node': b, 'type': 'main', 'index': 0})
def sticky(name, pos, w, h, color, text):
    node(name, 'n8n-nodes-base.stickyNote', 1, pos, {'content': text, 'width': w, 'height': h, 'color': color})
def llm_http(name, pos):
    node(name, 'n8n-nodes-base.httpRequest', 4.2, pos, {
        'method': 'POST', 'url': '={{ $json.llm_url }}', 'authentication': 'genericCredentialType', 'genericAuthType': 'httpHeaderAuth',
        'sendBody': True, 'specifyBody': 'json', 'jsonBody': '={{ JSON.stringify($json.llm_body) }}',
        'options': {'batching': {'batch': {'batchSize': 1, 'batchInterval': 3000}}, 'timeout': 60000}},
        credentials=CRED_HTTP, retryOnFail=True, maxTries=3, waitBetweenTries=5000)
def if_node(name, pos, left, op):
    node(name, 'n8n-nodes-base.if', 2, pos, {'conditions': {
        'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'loose', 'version': 1},
        'conditions': [{'id': str(uuid.uuid4()), 'leftValue': left, **op}], 'combinator': 'and'}, 'options': {}})
TABLE = {'__rl': True, 'mode': 'name', 'value': 'project_updates'}

# ---------------- Lane A: ingest (Gmail, Outlook, Slack, Teams) ----------------
CRED_OUTLOOK = {'microsoftOutlookOAuth2Api': {'id': '', 'name': 'Outlook account'}}
CRED_SLACK = {'slackApi': {'id': '', 'name': 'Slack bot token'}}
CRED_TEAMS = {'microsoftTeamsOAuth2Api': {'id': '', 'name': 'Teams (work or school account)'}}
CHANNEL_PICK = {'__rl': True, 'mode': 'list', 'value': ''}
EVERY_5 = {'rule': {'interval': [{'field': 'minutes', 'minutesInterval': 5}]}}
node('New Project Update Email', 'n8n-nodes-base.gmailTrigger', 1.3, [0, 300], {
    'pollTimes': {'item': [{'mode': 'everyX', 'value': 5, 'unit': 'minutes'}]}, 'simple': False,
    'filters': {'q': 'to:YOUR_EMAIL+projects@gmail.com', 'readStatus': 'unread'},
    'options': {'downloadAttachments': True, 'dataPropertyAttachmentsPrefixName': 'attachment_'}}, credentials=CRED_GMAIL)
node('New Outlook Email', 'n8n-nodes-base.microsoftOutlookTrigger', 1, [0, 480], {
    'pollTimes': {'item': [{'mode': 'everyX', 'value': 5, 'unit': 'minutes'}]}, 'event': 'messageReceived', 'output': 'raw',
    'filters': {'readStatus': 'unread'}, 'options': {'downloadAttachments': True, 'attachmentsPrefix': 'attachment_'}}, credentials=CRED_OUTLOOK)
code('Normalize Outlook', [240, 480], 'normalize_outlook.js')
node('Check Slack Every 5 Min', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 660], EVERY_5)
node('Get Slack Messages', 'n8n-nodes-base.slack', 2.2, [240, 660], {'authentication': 'accessToken', 'resource': 'channel', 'operation': 'history',
    'channelId': CHANNEL_PICK, 'returnAll': False, 'limit': 100, 'filters': {'oldest': '={{ $now.minus({ days: 3 }).toISO() }}'}}, credentials=CRED_SLACK)
code('Normalize Slack', [480, 660], 'normalize_slack.js')
node('Check Teams Every 5 Min', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 840], EVERY_5, disabled=True)
node('Get Teams Messages', 'n8n-nodes-base.microsoftTeams', 2, [240, 840], {'resource': 'channelMessage', 'operation': 'getAll',
    'teamId': CHANNEL_PICK, 'channelId': CHANNEL_PICK, 'returnAll': False, 'limit': 50}, credentials=CRED_TEAMS, disabled=True)
code('Normalize Teams', [480, 840], 'normalize_teams.js'); nodes[-1]['disabled'] = True
code('Ingest Config', [720, 480], 'ingest_config.js')
code('Split Into Documents', [960, 480], 'split_documents.js')
if_node('Office File?', [1200, 480], '={{ $json.kind }}', {'rightValue': 'zip', 'operator': {'type': 'string', 'operation': 'equals'}})
node('Unzip Office File', 'n8n-nodes-base.compression', 1.1, [1440, 360], {'operation': 'decompress', 'binaryPropertyName': 'file', 'outputPrefix': 'part_'})
code('Office XML to Text', [1680, 360], 'office_to_text.js')
code('Body and CSV to Text', [1680, 600], 'body_to_text.js')
code('Build LLM Request', [1920, 480], 'build_llm_request.js')
llm_http('LLM: Extract Facts', [2160, 480])
code('Parse Extraction', [2400, 480], 'parse_extraction.js', each=True)
node('Save Extraction', 'n8n-nodes-base.dataTable', 1.1, [2640, 480], {'resource': 'row', 'operation': 'insert', 'dataTableId': TABLE,
    'columns': {'mappingMode': 'autoMapInputData', 'value': {}, 'matchingColumns': [], 'schema': [], 'attemptToConvertTypes': False, 'convertFieldsToString': False}, 'options': {}})
code('Unique Emails', [2880, 480], 'unique_ids.js')
if_node('Gmail or Outlook?', [3120, 480], '={{ $json.mailbox }}', {'rightValue': 'gmail', 'operator': {'type': 'string', 'operation': 'equals'}})
node('Mark Email as Read', 'n8n-nodes-base.gmail', 2.1, [3360, 380], {'resource': 'message', 'operation': 'markAsRead', 'messageId': '={{ $json.message_id }}'}, credentials=CRED_GMAIL)
node('Mark Outlook Email as Read', 'n8n-nodes-base.microsoftOutlook', 2, [3360, 580], {'resource': 'message', 'operation': 'update',
    'messageId': {'__rl': True, 'mode': 'id', 'value': '={{ $json.message_id }}'}, 'updateFields': {'isRead': True}}, credentials=CRED_OUTLOOK)
for a_, b_ in [('New Project Update Email', 'Ingest Config'), ('New Outlook Email', 'Normalize Outlook'), ('Normalize Outlook', 'Ingest Config'),
             ('Check Slack Every 5 Min', 'Get Slack Messages'), ('Get Slack Messages', 'Normalize Slack'), ('Normalize Slack', 'Ingest Config'),
             ('Check Teams Every 5 Min', 'Get Teams Messages'), ('Get Teams Messages', 'Normalize Teams'), ('Normalize Teams', 'Ingest Config'),
             ('Ingest Config', 'Split Into Documents'), ('Split Into Documents', 'Office File?'),
             ('Unzip Office File', 'Office XML to Text'), ('Office XML to Text', 'Build LLM Request'), ('Body and CSV to Text', 'Build LLM Request'),
             ('Build LLM Request', 'LLM: Extract Facts'), ('LLM: Extract Facts', 'Parse Extraction'), ('Parse Extraction', 'Save Extraction'),
             ('Save Extraction', 'Unique Emails'), ('Unique Emails', 'Gmail or Outlook?')]:
    link(a_, b_)
link('Office File?', 'Unzip Office File', 0); link('Office File?', 'Body and CSV to Text', 1)
link('Gmail or Outlook?', 'Mark Email as Read', 0); link('Gmail or Outlook?', 'Mark Outlook Email as Read', 1)

# ---------------- Lane B: weekly brief ----------------
Y = 1250
node('Every Monday 07:30', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, Y - 100], {'rule': {'interval': [{'field': 'weeks', 'weeksInterval': 1, 'triggerAtDay': [1], 'triggerAtHour': 7, 'triggerAtMinute': 30}]}})
node('Run Brief Now', 'n8n-nodes-base.manualTrigger', 1, [0, Y + 100], {})
code('Brief Config', [240, Y], 'brief_config.js')
node('Get All Updates', 'n8n-nodes-base.dataTable', 1.1, [480, Y], {'resource': 'row', 'operation': 'get', 'dataTableId': TABLE, 'returnAll': True})
code('Score Portfolio', [720, Y], 'score_portfolio.js')
llm_http('LLM: Write Why and Ask', [960, Y]); nodes[-1]['onError'] = 'continueRegularOutput'
code('Render Brief', [1200, Y], 'render_brief.js')
node('Send Brief', 'n8n-nodes-base.gmail', 2.1, [1440, Y], {'resource': 'message', 'operation': 'send', 'sendTo': '={{ $json.to }}', 'subject': '={{ $json.subject }}',
    'emailType': 'html', 'message': '={{ $json.html }}', 'options': {'appendAttribution': False}}, credentials=CRED_GMAIL)
for a, b in [('Every Monday 07:30', 'Brief Config'), ('Run Brief Now', 'Brief Config'), ('Brief Config', 'Get All Updates'), ('Get All Updates', 'Score Portfolio'),
             ('Score Portfolio', 'LLM: Write Why and Ask'), ('LLM: Write Why and Ask', 'Render Brief'), ('Render Brief', 'Send Brief')]:
    link(a, b)

# ---------------- Lane C: demo seeder ----------------
Y = 1750
node('Send Demo Emails', 'n8n-nodes-base.manualTrigger', 1, [0, Y], {})
code('Build 8 Sample Emails', [240, Y], 'seed_emails.js')
if_node('Post to Slack?', [480, Y], '={{ $json.channel }}', {'rightValue': 'slack', 'operator': {'type': 'string', 'operation': 'equals'}})
node('Post Sample to Slack', 'n8n-nodes-base.slack', 2.2, [720, Y - 150], {'authentication': 'accessToken', 'resource': 'message', 'operation': 'post',
    'select': 'channel', 'channelId': CHANNEL_PICK, 'messageType': 'text', 'text': '={{ $json.message }}', 'otherOptions': {'includeLinkToWorkflow': False}}, credentials=CRED_SLACK)
if_node('Has Attachment?', [720, Y + 50], '={{ $json.has_attachment }}', {'rightValue': '', 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}})
send = {'resource': 'message', 'operation': 'send', 'sendTo': '={{ $json.to }}', 'subject': '={{ $json.subject }}', 'emailType': '={{ $json.email_type }}', 'message': '={{ $json.message }}'}
node('Send Sample With Attachment', 'n8n-nodes-base.gmail', 2.1, [960, Y - 50], {**send, 'options': {'appendAttribution': False, 'attachmentsUi': {'attachmentsBinary': [{'property': 'att'}]}}}, credentials=CRED_GMAIL)
node('Send Sample', 'n8n-nodes-base.gmail', 2.1, [960, Y + 150], {**send, 'options': {'appendAttribution': False}}, credentials=CRED_GMAIL)
link('Send Demo Emails', 'Build 8 Sample Emails'); link('Build 8 Sample Emails', 'Post to Slack?')
link('Post to Slack?', 'Post Sample to Slack', 0); link('Post to Slack?', 'Has Attachment?', 1)
link('Has Attachment?', 'Send Sample With Attachment', 0); link('Has Attachment?', 'Send Sample', 1)

# ---------------- Notes ----------------
sticky('Overview', [-40, -260], 1500, 300, 4, """## Portfolio Pulse: messy project updates in, weekly leadership brief out
**Lane 1 (ingest, every 5 min):** reads updates from **Gmail, Outlook and Slack** (Teams branch ready for Microsoft 365 work accounts, switched off) in any of 8 formats: templates, HTML tables, free text, reply threads, Excel, CSV, Word minutes, one-line messages. Each source is normalised to one shape, split into documents, Office files converted to text, and a free open-source LLM **extracts facts only**. One row per document goes to the Data Table `project_updates`.
**Lane 2 (brief, Mondays 07:30):** merges updates per project (newest wins), **infers status in code** from dates and signals (never copied from messages), scores attention, has the LLM write a why/ask line for the top 3, and emails the brief.
**Lane 3 (demo):** sends 8 fictional samples: 6 to Gmail, 1 to Outlook, 1 to Slack.""")
sticky('Setup', [1500, -260], 1660, 300, 6, """## Setup
1. **Data Table** `project_updates` with 5 string columns: `doc_id`, `message_id`, `received_at`, `source`, `extraction_json`.
2. **Gmail** credential on all Gmail nodes; replace `YOUR_EMAIL` in the Gmail trigger, *Build 8 Sample Emails* and *Brief Config*.
3. **LLM:** Header Auth `Authorization: Bearer <free key>` on both LLM nodes; model and URL in *Ingest Config* and *Brief Config*.
4. **Outlook:** a free Outlook.com account just for this; connect it on *New Outlook Email*; put its address in *Build 8 Sample Emails*.
5. **Slack:** a free workspace + channel `#project-updates`; a Slack app bot token (scopes `channels:history`, `channels:read`, `chat:write`), invite the bot to the channel, pick the channel in *Get Slack Messages* and *Post Sample to Slack*.
6. **Teams (optional):** needs a work or school Microsoft 365 account. Enable the 3 Teams nodes, connect, pick team and channel.
7. Publish, run **Send Demo Emails**, wait 5 to 10 minutes, then run **Run Brief Now**.""")
sticky('Lane 1', [-40, 200], 3580, 760, 7, '### Lane 1: ingest from Gmail, Outlook, Slack (and Teams), then extract facts')
sticky('Lane 2', [-40, 1110], 1660, 320, 7, '### Lane 2: score and write the weekly brief')
sticky('Lane 3', [-40, 1530], 1200, 480, 7, '### Lane 3: demo data (8 fictional updates across Gmail, Outlook and Slack; dates relative to today)')

wf = {'name': 'Portfolio Pulse: Weekly Leadership Brief from Project Emails', 'nodes': nodes, 'connections': conns, 'active': False,
      'settings': {'executionOrder': 'v1'}, 'pinData': {}}
out = ROOT / 'workflow' / 'portfolio-pulse.n8n.json'; out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(wf, indent=2, ensure_ascii=False))
print('wrote', out, len(nodes), 'nodes')
