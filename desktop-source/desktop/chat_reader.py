"""Local chat classification. No network or credentials needed."""
import json, sys, unicodedata

def norm(text):
    chars = unicodedata.normalize('NFKC', text or '').lower()
    return ' '.join(''.join(' ' if unicodedata.category(c).startswith(('P','Z','Cf')) else c for c in chars).split())

def inspect(data):
    pending = 0
    matched = False
    uncertain = False
    opener = norm(data['opening'])
    for row in data['rows']:
        if row['incoming']:
            pending += 1
        else:
            pending = 0
            text = norm(row['body'])
            matched |= bool(opener and (opener == text or (len(opener)>=20 and opener in text)))
            uncertain |= bool(row.get('failed'))
    action = 'reply' if pending else 'skip' if any(not row['incoming'] for row in data['rows']) or not opener else 'open'
    return dict(action=action,pending=pending,matched=matched,count=len(data['rows']))

if __name__ == '__main__':
    print(json.dumps(inspect(json.loads(sys.stdin.buffer.read().decode('utf8')))))
