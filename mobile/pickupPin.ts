// Keep the input buffer synchronous even when several native presses precede a render.
export function createPickupPin(render: (digits: string) => void) {
  let digits = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let submitting = false;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
  }

  function press(key: string, start: (code: string) => Promise<void>) {
    if (submitting) return;
    if (key === 'C') digits = '';
    else if (key === '⌫') digits = digits.slice(0, -1);
    else if (/^[0-9]$/.test(key) && digits.length < 4) digits += key;
    else return;
    cancel();
    render(digits);
    if (digits.length === 4) timer = setTimeout(() => void submit(start), 120);
  }

  async function submit(start: (code: string) => Promise<void>) {
    if (submitting || digits.length !== 4) return;
    cancel();
    submitting = true;
    try {
      await start(digits);
    } finally {
      digits = '';
      submitting = false;
      render('');
    }
  }

  return { press, submit, cancel };
}
