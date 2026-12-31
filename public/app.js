const form = document.querySelector('#registration');
const details = document.querySelector('#details');
const error = document.querySelector('#error');
const submit = document.querySelector('#submit');
const success = document.querySelector('#success');
function updateDetails() {
  const yes = form.elements.available.value === 'Yes';
  details.hidden = !yes;
  details.disabled = !yes;
}
form.addEventListener('change', event => {
  if (event.target.name === 'available') updateDetails();
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  const body = { available: data.get('available') };
  if (body.available === 'Yes') {
    body.name = data.get('name');
    body.age = Number(data.get('age'));
    body.gender = data.get('gender');
  }
  submit.disabled = true;
  error.hidden = true;
  try {
    const response = await fetch('/api/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not save your response.');
    form.hidden = true;
    success.hidden = false;
    document.querySelector('#again').focus();
  } catch (e) {
    error.textContent = e.message || 'Could not save your response. Please try again.';
    error.hidden = false;
  } finally {
    submit.disabled = false;
  }
});
document.querySelector('#again').addEventListener('click', () => {
  form.reset();
  updateDetails();
  success.hidden = true;
  form.hidden = false;
  form.querySelector('input[name="available"]').focus();
});
updateDetails();
