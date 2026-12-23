// sg-obs config, hosts from site.json at client v1.5.0 (test.mykneescore.com, mykneescore.com, www.mykneescore.com added 23 Dec 2026). From (Site__Template__Observability sites/mykneescore.health.sovereignweb.site/site.json, 790227c; country from ab193bd; visitor from 6c57829).
// Public on purpose: each lane token can only append, and the key can only encrypt.
window.SG_OBS_CONFIG = {
 "about": "sg-obs public config for mykneescore.health.sovereignweb.site (cl-1.observability@dinis, 15 December 2026). Public on purpose: each append token can only write to its lane, and the key can only encrypt. Copied from Site__Template__Observability 790227c, with enabled set to true once privacy.html said so.",
 "enabled": true,
 "site": "mykneescore.health.sovereignweb.site",
 "hosts": [
  "mykneescore.health.sovereignweb.site",
  "diniscruz-agent.github.io",
  "test.mykneescore.com",
  "mykneescore.com",
  "www.mykneescore.com"
 ],
 "endpoint": "https://dev.send.sgraph.ai",
 "vault_id": "looofvb7",
 "lanes": [
  "3f97e99761795534fb8f6928090913de20982c9c562c55a58a7653ab0648f9c2",
  "482093e5549923fb64366712e179c0b6b92b01dee58b5f45a538e255267756e1",
  "d80f146788195eb2d5bc82b8d775979439d0e2a12d7eb42eb090197bb39a0860",
  "ed60e83b7179c67c9368f400daf16a753706d39f50e40092b94cf829ac7787ae",
  "95f35155e40bc036a72a965e59f5e46c893362d6de58ed67042d5c299e8383c6",
  "672fe6f2b60e6fbb9f2f826d494464a29be1455ee796efe8e5cff52e523df227",
  "2b4c4c8950b541a4efa3e5a182b98942ef5dad304225ff6db190876f0d66a5b0",
  "df362f50c509e010f82501696985afd691d5e904d442a5d9dbb358c8420fd543"
 ],
 "recipient": {
  "fingerprint": "sha256:422b6f35740b9a00",
  "encrypt": "-----BEGIN PUBLIC KEY-----\nMIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAxlHVCmmx8yKe7BpiqCEQ\n4heL9zXnYU1dXHkzKdPuQFduNYpSSyJH72Et1VqwafAqGE2SwpH2LAM1y5FVHT9X\nVvtI6F7QCyvKBYSk6wKSfj2O1cTBMDoF8t/X2E0jsx10nvYcFXovIWpmnVrDhxjz\nRNzFelneyS+fqbjwB5P6tRMklOrRNYZkReAKZOkRf9KOuTD43TVlRORUwpwg+lJp\nMCVM+5juebA3fIN5ItOeCbz5UqeMemIlOks7BOnzcrS2TLTqxiAHNXw6vpwc6ggB\njpw5a+bC7CxVxPgn33aS6LhY+ljrkH5KlQ4GLaEjItFQejvATkO+Ig2JukNftuCo\nDeBieOkzaq1D0cmnI6LZV2MM0D1pUMEG6ePSuCRY7XHYt6mPtzfPxtYARkzgurjM\nEsGol1tHK5QzvsY9SbScw0sudZk6N1oMXsrlRmP4y/HYbtIm7dOZbQac23sm3EhQ\nfFs6J6XchKUmfMvcTrt+/AMLUxzc1QRMWr9H1FISVDoR3tD6ksKLe9k8eYkDtwjk\n7NrPaXf/K2RD7fmQxgPhPCeUEkLJ4mUPMWRqeU0wFaq9vwoF0qlBLRT9NlqIxEts\nRxpJX2Ff6W2r/pBssvscAcEwRSEh5E46NL20qBfYUpuDCRkAI5XH2JWhEpzenvXL\nrZ5XKxwCV2/BeDv+wqZHGTECAwEAAQ==\n-----END PUBLIC KEY-----\n"
 },
 "cap": 4,
 "pause_key": "sg.obs.off",
 "about_url": "/privacy.html#counting",
 "privacy_url": "/privacy.html",
 "event_cap": 20,
 "country": true,
 "visitor": true,
 "visitor_days": 30
};
