# Nightly order export crashes

## Goal
The nightly job `export_orders.py` stopped working after the shop added
larger orders. Find why it fails and fix the script so the nightly total is
right again.

The script as it runs today:

```python
import csv
import sys

total = 0.0
with open(sys.argv[1]) as f:
    for row in csv.DictReader(f):
        total += float(row['amount'])
print(f'{total:.2f}')
```

Last night's input file, `orders.csv`:

```
order_id,amount
1001,19.99
1002,"1,250.00"
1003,
1004,5.01
```

What the job printed:

```
Traceback (most recent call last):
  File "export_orders.py", line 7, in <module>
    total += float(row['amount'])
ValueError: could not convert string to float: '1,250.00'
```

An empty amount means the order was cancelled; it counts as zero.

## Done check
`python3 export_orders.py orders.csv` exits 0 and prints `1275.00` for the
input above, and a bad amount such as `abc` still stops the job with an
error that names the order id.

## Hand back
- `export_orders.py`: the fixed script.
- `orders.csv`: the input above, saved next to it.
- `cause.md`: two or three sentences on why it failed, and the output of the
  command in the done check.
