with open('apps/web/app/organizer/page.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

newEvent_end_tag = '</form>\n          </div>\n        </div>\n      )}'
idx_newEvent = content.find('      {showNewEventModal && (')
idx_newEvent_end = content.find(newEvent_end_tag, idx_newEvent) + len(newEvent_end_tag)

idx_newCol = content.find('      {showNewCollectionModal && (')
idx_newCol_end = content.find(newEvent_end_tag, idx_newCol) + len(newEvent_end_tag)

idx_inviting = content.find('      {invitingEvent && (')
inviting_end_tag = '{t("Close")}\n              </button>\n            </div>\n          </div>\n        </div>\n      )}'
idx_inviting_end = content.find(inviting_end_tag, idx_inviting) + len(inviting_end_tag)

idx_template = content.find('      {templateEvent && (')
idx_template_end = content.find('</form>\n            )}\n          </div>\n        </div>\n      )}', idx_template)
if idx_template_end == -1:
    idx_template_end = content.find('          </div>\n        </div>\n      )}\n\n      {/* QR Claims Modal */}', idx_template) + len('          </div>\n        </div>\n      )}')

print('templateEvent end:', idx_template_end)

# Let's clean the 3 chunks:
# Chunk 1: between idx_newEvent_end and idx_newCol
# Chunk 2: between idx_newCol_end and idx_inviting
# Chunk 3: between idx_inviting_end and idx_template

cleaned = (
    content[:idx_newEvent_end]
    + '\n\n'
    + content[idx_newCol:idx_newCol_end]
    + '\n\n'
    + content[idx_inviting:idx_inviting_end]
    + '\n\n'
    + content[idx_template:]
)

with open('apps/web/app/organizer/page.tsx', 'w', encoding='utf-8') as f:
    f.write(cleaned)

print('Cleaned! New length:', len(cleaned))
